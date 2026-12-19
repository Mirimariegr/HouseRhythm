import { useEffect, useRef, useState } from 'react';
import { t } from '../i18n';

const FRAME = 260; // tamaño del marco en pantalla
const OUT = 256; // tamaño de la imagen guardada

/** Recortador de foto de perfil: arrastra para mover, desliza para ampliar y aplica. */
export function ImageCropper({ file, onApply, onCancel }: { file: File; onApply: (dataUrl: string) => void; onCancel: () => void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef<{ id: number; x: number; y: number; px: number; py: number } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  if (!img) return null;
  const base = FRAME / Math.min(img.width, img.height); // escala para cubrir el marco
  const scale = base * zoom;
  const w = img.width * scale;
  const h = img.height * scale;
  const clamp = (p: { x: number; y: number }, s = scale) => {
    const mx = Math.max(0, (img.width * s - FRAME) / 2);
    const my = Math.max(0, (img.height * s - FRAME) / 2);
    return { x: Math.min(mx, Math.max(-mx, p.x)), y: Math.min(my, Math.max(-my, p.y)) };
  };

  const apply = () => {
    const c = document.createElement('canvas');
    c.width = c.height = OUT;
    const ctx = c.getContext('2d')!;
    // Centro del marco en coordenadas de la imagen original
    const cx = img.width / 2 - pos.x / scale;
    const cy = img.height / 2 - pos.y / scale;
    const side = FRAME / scale;
    ctx.drawImage(img, cx - side / 2, cy - side / 2, side, side, 0, 0, OUT, OUT);
    onApply(c.toDataURL('image/jpeg', 0.85));
  };

  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center p-4" style={{ background: 'rgba(10, 16, 14, 0.92)' }} role="dialog" aria-modal="true" aria-label={t('Ajustar la foto')}>
      <p className="text-white font-semibold mb-1">{t('Ajusta la foto')}</p>
      <p className="text-white/70 text-sm mb-4">{t('Arrastra para moverla y usa la barra para acercarla.')}</p>
      <div
        className="relative overflow-hidden rounded-full touch-none select-none cursor-grab"
        style={{ width: FRAME, height: FRAME, boxShadow: '0 0 0 3px var(--sun)' }}
        onPointerDown={(e) => {
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, px: pos.x, py: pos.y };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || d.id !== e.pointerId) return;
          setPos(clamp({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y }));
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        <img src={img.src} alt="" draggable={false} className="absolute max-w-none pointer-events-none"
          style={{ width: w, height: h, left: FRAME / 2 - w / 2 + pos.x, top: FRAME / 2 - h / 2 + pos.y }} />
      </div>
      <label className="w-full max-w-xs mt-6 flex items-center gap-3 text-white">
        <span className="text-sm">−</span>
        <input id="crop-zoom" type="range" min={1} max={4} step={0.01} value={zoom} className="flex-1 accent-[var(--sun)]" aria-label={t('Zoom')}
          onChange={(e) => {
            const z = Number(e.target.value);
            setZoom(z);
            setPos((p) => clamp(p, base * z));
          }} />
        <span className="text-sm">+</span>
      </label>
      <div className="flex gap-2 mt-6 w-full max-w-xs">
        <button className="btn flex-1" style={{ background: 'rgba(255,255,255,.12)', color: '#fff' }} onClick={onCancel}>{t('Cancelar')}</button>
        <button className="btn btn-primary flex-1" onClick={apply}>{t('Aplicar')}</button>
      </div>
    </div>
  );
}
