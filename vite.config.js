import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Security headers applied to both dev server and preview server
const securityHeaders = {
  'Content-Security-Policy':
    "default-src 'self'; " +
    // React + Vite يحتاجان unsafe-inline و unsafe-eval في dev mode
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://apis.google.com https://*.firebaseio.com https://*.googleapis.com; " +
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com; " +
    "font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com data:; " +
    "img-src 'self' data: blob: https://*.googleapis.com https://*.firebaseapp.com; " +
    "connect-src 'self' https://*.firebaseio.com wss://*.firebaseio.com https://*.googleapis.com https://*.firebaseapp.com https://*.ngrok-free.dev; " +
    // يمنع تحميل Flash/Java plugins
    "object-src 'none'; " +
    // يمنع هجوم Base Tag Injection
    "base-uri 'self'; " +
    // يمنع إرسال Forms لمصادر خارجية
    "form-action 'self'; " +
    // يمنع تضمين الموقع داخل iframe (HTTP header فقط - meta tag لا تدعمه)
    "frame-ancestors 'none';",
  // Prevents Clickjacking
  'X-Frame-Options': 'DENY',
  // Prevents MIME-type sniffing
  'X-Content-Type-Options': 'nosniff',
  // Controls referrer information
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // Restricts browser features
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: [
      'nuttiness-gristle-urgent.ngrok-free.dev',
      '.ngrok-free.dev',
    ],
    headers: securityHeaders,
  },
  preview: {
    headers: securityHeaders,
  },
  build: {
    sourcemap: false, // يمنع كشف السورس كود (Source Code) بعد الرفع
  }
})
