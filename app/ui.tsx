'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

export function Logout() {
  return (
    <button className="btn" onClick={async () => { await fetch('/api/logout', { method: 'POST' }); window.location.href = '/login'; }}>
      Гарах
    </button>
  );
}

export function ExcelUpload({ has }: { has: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(file: File) {
    if (has && !confirm('Одоогийн жагсаалтыг шинэ файлаар солих уу?')) return;
    setBusy(true); setMsg(null);
    const body = new FormData();
    body.set('file', file);
    const res = await fetch('/api/excel', { method: 'POST', body }).catch(() => null);
    const j = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) { setMsg({ text: j?.error || 'Файлыг илгээж чадсангүй.', ok: false }); return; }
    setMsg({ text: `${j.students} сурагчийг ${j.classes} ангид хуваалаа.` + (j.duplicates ? ` Давхардсан ${j.duplicates} мөрийг алгаслаа.` : ''), ok: true });
    router.refresh();
  }

  return (
    <div className="upload">
      <input ref={input} type="file" accept=".xlsx,.xls,.csv,.numbers" hidden
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) send(f); }} />
      <button className={has ? 'btn' : 'btn primary'} disabled={busy} onClick={() => input.current?.click()}>
        {busy ? 'Уншиж байна…' : has ? 'Жагсаалт солих' : 'Excel оруулах'}
      </button>
      {msg && <p className={msg.ok ? 'msg ok' : 'msg bad'} role="status">{msg.text}</p>}
    </div>
  );
}
