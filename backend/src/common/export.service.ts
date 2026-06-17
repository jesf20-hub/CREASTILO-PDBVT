import { Injectable } from '@nestjs/common';

@Injectable()
export class ExportService {
  toCSV(data: any[], filename: string, columns?: string[]) {
    if (!data || data.length === 0) {
      return { content: '', filename, contentType: 'text/csv' };
    }

    const headers = columns || Object.keys(data[0]);
    const csvRows = [headers.join(',')];

    for (const row of data) {
      const flat = this.flattenRow(row);
      const values = headers.map((h) => {
        const val = flat[h];
        if (val === null || val === undefined) return '';
        const str = String(val);
        return str.includes(',') || str.includes('"') || str.includes('\n')
          ? `"${str.replace(/"/g, '""')}"`
          : str;
      });
      csvRows.push(values.join(','));
    }

    return {
      content: csvRows.join('\n'),
      filename: `${filename}.csv`,
      contentType: 'text/csv; charset=utf-8',
    };
  }

  toExcel(data: any[], filename: string, columns?: { key: string; label: string }[]) {
    if (!data || data.length === 0) {
      return this.simpleExcel([], filename, []);
    }
    const cols = columns || Object.keys(data[0]).map((k) => ({ key: k, label: k }));
    return this.simpleExcel(data, filename, cols);
  }

  private simpleExcel(data: any[], filename: string, columns: { key: string; label: string }[]) {
    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
    xml += '<?mso-application progid="Excel.Sheet"?>\n';
    xml += '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"\n';
    xml += '  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">\n';
    xml += '  <Worksheet ss:Name="Datos">\n<Table>\n';
    xml += '    <Row>' + columns.map((c) => `<Cell><Data ss:Type="String"><B>${this.escapeXml(c.label)}</B></Data></Cell>`).join('') + '</Row>\n';

    for (const row of data) {
      const flat = this.flattenRow(row);
      xml += '    <Row>' + columns.map((c) => `<Cell><Data ss:Type="String">${this.escapeXml(String(flat[c.key] ?? ''))}</Data></Cell>`).join('') + '</Row>\n';
    }

    xml += '  </Table>\n</Worksheet>\n</Workbook>';
    return { content: xml, filename: `${filename}.xls`, contentType: 'application/vnd.ms-excel' };
  }

  private flattenRow(obj: any, prefix = ''): Record<string, any> {
    const result: Record<string, any> = {};
    for (const key of Object.keys(obj)) {
      const val = obj[key];
      const fullKey = prefix ? `${prefix}_${key}` : key;
      if (val && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date)) {
        Object.assign(result, this.flattenRow(val, fullKey));
      } else {
        result[fullKey] = val;
      }
    }
    return result;
  }

  private escapeXml(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
}
