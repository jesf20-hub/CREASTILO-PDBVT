import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ConfiguracionService {
  constructor(private prisma: PrismaService) {}

  async get() {
    let config = await this.prisma.configuracionGeneral.findFirst();
    if (!config) {
      config = await this.prisma.configuracionGeneral.create({
        data: { empresaNombre: '', empresaRfc: '' },
      });
    }
    return config;
  }

  async update(data: any) {
    let config = await this.prisma.configuracionGeneral.findFirst();
    if (!config) {
      config = await this.prisma.configuracionGeneral.create({
        data: { empresaNombre: data.empresaNombre || '', empresaRfc: data.empresaRfc || '' },
      });
    }
    return this.prisma.configuracionGeneral.update({
      where: { id: config.id },
      data: {
        empresaNombre: data.empresaNombre,
        empresaRfc: data.empresaRfc,
        empresaDireccion: data.empresaDireccion,
        empresaTelefono: data.empresaTelefono,
        empresaEmail: data.empresaEmail,
        ivaPorcentaje: data.ivaPorcentaje,
        moneda: data.moneda,
        logoUrl: data.logoUrl,
        // Fase 1 (ADR-011). Vacío en límite = sin límite.
        margenMinimo: data.margenMinimo === undefined ? undefined : Math.min(Math.max(Number(data.margenMinimo) || 0, 0), 99),
        limiteEfectivoCaja: data.limiteEfectivoCaja === undefined ? undefined : data.limiteEfectivoCaja === null || data.limiteEfectivoCaja === '' ? null : Number(data.limiteEfectivoCaja),
      },
    });
  }
}
