import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';

const execAsync = promisify(exec);

@Injectable()
export class BackupService {
  private readonly logger = new Logger(BackupService.name);

  private findPgDump(): string {
    const pgDirs = [
      'C:\\Program Files\\PostgreSQL\\18\\bin\\pg_dump.exe',
      'C:\\Program Files\\PostgreSQL\\17\\bin\\pg_dump.exe',
      'C:\\Program Files\\PostgreSQL\\16\\bin\\pg_dump.exe',
      'pg_dump',
    ];
    for (const pg of pgDirs) {
      if (pg === 'pg_dump') return 'pg_dump';
      if (fs.existsSync(pg)) return pg;
    }
    throw new InternalServerErrorException('pg_dump no encontrado. Instala PostgreSQL tools.');
  }

  async createBackup(): Promise<{ filename: string; path: string; size: number }> {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) throw new InternalServerErrorException('DATABASE_URL no configurada');

    let match = dbUrl.match(/postgresql:\/\/([^:]+):([^@]+)@([^:]+):(\d+)\/([^?]+)/);
    if (!match) {
      match = dbUrl.match(/postgresql:\/\/([^@]+)@([^:]+):(\d+)\/([^?]+)/);
      if (!match) throw new InternalServerErrorException('DATABASE_URL mal formada');
      const [, user, host, port, db] = match;
      const password = '';
      return this.runBackup(user, password, host, port, db);
    }

    const [, user, password, host, port, db] = match;
    return this.runBackup(user, password, host, port, db);
  }

  private async runBackup(
    user: string, password: string, host: string, port: string, db: string,
  ): Promise<{ filename: string; path: string; size: number }> {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dir = path.join(process.cwd(), 'backups');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    const filename = `backup-erp-${timestamp}.dump`;
    const filepath = path.join(dir, filename);
    const pgDump = this.findPgDump();

    try {
      const env = { ...process.env };
      if (password) env.PGPASSWORD = password;
      await execAsync(
        `"${pgDump}" -h ${host} -p ${port} -U ${user} -F c -b -v -f "${filepath}" ${db}`,
        { env, timeout: 120000 },
      );
    } catch (err: any) {
      this.logger.error(`Backup failed: ${err.message}`);
      throw new InternalServerErrorException('Error al crear backup. Asegúrate de que pg_dump esté en el PATH.');
    }

    const stats = fs.statSync(filepath);
    return { filename, path: filepath, size: stats.size };
  }

  async listBackups(): Promise<{ filename: string; size: number; createdAt: Date }[]> {
    const dir = path.join(process.cwd(), 'backups');
    if (!fs.existsSync(dir)) return [];

    return fs.readdirSync(dir)
      .filter((f) => f.endsWith('.dump'))
      .map((f) => {
        const stats = fs.statSync(path.join(dir, f));
        return { filename: f, size: stats.size, createdAt: stats.mtime };
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
}
