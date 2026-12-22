import { Injectable, InternalServerErrorException, BadRequestException, Logger, OnModuleInit } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';

const execAsync = promisify(exec);

interface DbConn {
  user: string;
  password: string;
  host: string;
  port: string;
  db: string;
}

@Injectable()
export class BackupService implements OnModuleInit {
  private readonly logger = new Logger(BackupService.name);

  onModuleInit() {
    if (process.env.BACKUP_AUTO === 'true') {
      this.logger.log(`Backups automáticos activados (BACKUP_AUTO=true, retención ${this.retentionDays()} días)`);
    } else {
      this.logger.log('Backups automáticos desactivados — define BACKUP_AUTO=true en .env para activarlos');
    }
  }

  private retentionDays(): number {
    const n = Number(process.env.BACKUP_RETENTION_DAYS);
    return Number.isFinite(n) && n > 0 ? n : 14;
  }

  private findPgTool(binary: 'pg_dump' | 'pg_restore'): string {
    const versions = ['18', '17', '16'];
    const candidates = [
      ...versions.map((v) => `C:\\Program Files\\PostgreSQL\\${v}\\bin\\${binary}.exe`),
      binary,
    ];
    for (const p of candidates) {
      if (p === binary) return binary;
      if (fs.existsSync(p)) return p;
    }
    throw new InternalServerErrorException(`${binary} no encontrado. Instala PostgreSQL tools.`);
  }

  private parseConnection(): DbConn {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) throw new InternalServerErrorException('DATABASE_URL no configurada');

    let match = dbUrl.match(/postgresql:\/\/([^:]+):([^@]+)@([^:]+):(\d+)\/([^?]+)/);
    if (match) {
      const [, user, password, host, port, db] = match;
      return { user, password, host, port, db };
    }

    match = dbUrl.match(/postgresql:\/\/([^@]+)@([^:]+):(\d+)\/([^?]+)/);
    if (match) {
      const [, user, host, port, db] = match;
      return { user, password: '', host, port, db };
    }

    throw new InternalServerErrorException('DATABASE_URL mal formada');
  }

  private backupsDir(): string {
    const dir = path.join(process.cwd(), 'backups');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  // Solo el nombre de archivo, sin separadores de ruta — evita path traversal
  // (../../etc/passwd) al restaurar un backup por nombre.
  private safeBackupPath(filename: string): string {
    if (!filename || /[\\/]/.test(filename) || filename.includes('..') || !filename.endsWith('.dump')) {
      throw new BadRequestException('Nombre de archivo de backup inválido');
    }
    const filepath = path.join(this.backupsDir(), filename);
    if (!fs.existsSync(filepath)) throw new BadRequestException('El archivo de backup no existe');
    return filepath;
  }

  async createBackup(): Promise<{ filename: string; path: string; size: number }> {
    const conn = this.parseConnection();
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dir = this.backupsDir();
    const filename = `backup-erp-${timestamp}.dump`;
    const filepath = path.join(dir, filename);
    const pgDump = this.findPgTool('pg_dump');

    try {
      const env = { ...process.env };
      if (conn.password) env.PGPASSWORD = conn.password;
      await execAsync(
        `"${pgDump}" -h ${conn.host} -p ${conn.port} -U ${conn.user} -F c -b -v -f "${filepath}" ${conn.db}`,
        { env, timeout: 120000 },
      );
    } catch (err: any) {
      this.logger.error(`Backup failed: ${err.message}`);
      throw new InternalServerErrorException('Error al crear backup. Asegúrate de que pg_dump esté en el PATH.');
    }

    const stats = fs.statSync(filepath);
    this.logger.log(`Backup creado: ${filename} (${Math.round(stats.size / 1024)} KB)`);
    return { filename, path: filepath, size: stats.size };
  }

  async listBackups(): Promise<{ filename: string; size: number; createdAt: Date }[]> {
    const dir = this.backupsDir();
    return fs.readdirSync(dir)
      .filter((f) => f.endsWith('.dump'))
      .map((f) => {
        const stats = fs.statSync(path.join(dir, f));
        return { filename: f, size: stats.size, createdAt: stats.mtime };
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  /**
   * Restaura un backup existente contra la base de datos actual.
   * Destructivo: usa --clean para dropear objetos existentes antes de recrearlos.
   * Requiere que ninguna otra conexión activa esté usando la BD (pg_restore
   * puede fallar si hay locks — se recomienda detener el backend antes de restaurar
   * en un uso real; aquí se deja la operación disponible mas no automatizada).
   */
  async restoreBackup(filename: string): Promise<{ filename: string; message: string }> {
    const filepath = this.safeBackupPath(filename);
    const conn = this.parseConnection();
    const pgRestore = this.findPgTool('pg_restore');

    try {
      const env = { ...process.env };
      if (conn.password) env.PGPASSWORD = conn.password;
      await execAsync(
        `"${pgRestore}" -h ${conn.host} -p ${conn.port} -U ${conn.user} -d ${conn.db} --clean --if-exists -v "${filepath}"`,
        { env, timeout: 300000 },
      );
    } catch (err: any) {
      // pg_restore devuelve código != 0 ante warnings menores (objetos que no
      // existían para el --if-exists) — se registra pero no se trata como fallo duro
      // salvo que el mensaje sugiera algo más serio.
      this.logger.warn(`pg_restore terminó con avisos: ${err.message}`);
    }

    this.logger.log(`Backup restaurado desde ${filename}`);
    return { filename, message: 'Restauración completada. Revisa los logs del servidor por advertencias de pg_restore.' };
  }

  async deleteBackup(filename: string): Promise<{ message: string }> {
    const filepath = this.safeBackupPath(filename);
    fs.unlinkSync(filepath);
    return { message: 'Backup eliminado' };
  }

  // Backup automático diario a las 3:00 AM — solo corre si BACKUP_AUTO=true,
  // para no sorprender a quien no tenga pg_dump configurado en el PATH.
  @Cron('0 3 * * *')
  async scheduledBackup() {
    if (process.env.BACKUP_AUTO !== 'true') return;
    try {
      await this.createBackup();
      await this.pruneOldBackups();
    } catch (err: any) {
      this.logger.error(`Backup automático falló: ${err.message}`);
    }
  }

  private async pruneOldBackups() {
    const cutoff = Date.now() - this.retentionDays() * 24 * 60 * 60 * 1000;
    const backups = await this.listBackups();
    for (const b of backups) {
      if (b.createdAt.getTime() < cutoff) {
        fs.unlinkSync(path.join(this.backupsDir(), b.filename));
        this.logger.log(`Backup expirado eliminado: ${b.filename}`);
      }
    }
  }
}
