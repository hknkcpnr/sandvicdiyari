import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export async function GET(_request, { params }) {
  try {
    const resolved = await params;
    const rawName = String(resolved?.filename || '').trim();
    const safeName = path.basename(rawName);

    if (!safeName || safeName !== rawName || safeName.includes('..')) {
      return new NextResponse('Geçersiz dosya adı.', { status: 400 });
    }

    const ext = path.extname(safeName).toLowerCase();
    const contentType = MIME_BY_EXT[ext];
    if (!contentType) {
      return new NextResponse('Desteklenmeyen dosya türü.', { status: 400 });
    }

    const uploadDir = path.resolve(process.cwd(), 'public', 'uploads');
    const filePath = path.resolve(uploadDir, safeName);

    if (!filePath.startsWith(uploadDir + path.sep)) {
      return new NextResponse('Yetkisiz erişim.', { status: 403 });
    }

    if (!fs.existsSync(filePath)) {
      return new NextResponse('Görsel bulunamadı.', { status: 404 });
    }

    const buffer = await fs.promises.readFile(filePath);
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (err) {
    console.error('Upload serve error:', err);
    return new NextResponse('Görsel okunamadı.', { status: 500 });
  }
}
