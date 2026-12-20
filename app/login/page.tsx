'use client';
import { useState } from 'react';

export default function Login() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError('');
    const f = new FormData(e.currentTarget);
    const res = await fetch('/api/login', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ user: f.get('user'), password: f.get('password') }),
    }).catch(() => null);
    const body = await res?.json().catch(() => null);
    // For troubleshooting. The password itself is never logged, only its length.
    console.log('[login]', {
      status: res?.status ?? 'no response', ok: !!res?.ok, error: body?.error ?? null,
      user: f.get('user'), passwordLength: String(f.get('password') ?? '').length, time: new Date().toISOString(),
    });
    if (res?.ok) { window.location.href = '/'; return; }
    setError(body?.error || 'Сервертэй холбогдож чадсангүй.');
    setBusy(false);
  }

  return (
    <main className="login">
      <form className="card" onSubmit={submit}>
        <p className="eyebrow">БМТТ · 2-р сургууль</p>
        <h1>Зураг тааруулагч</h1>
        <label>Нэвтрэх нэр<input name="user" autoComplete="username" required autoFocus /></label>
        <label>Нууц үг
          <span className="pw">
            <input name="password" type={show ? 'text' : 'password'} autoComplete="current-password" required />
            <button type="button" onClick={() => setShow(!show)} aria-pressed={show}>{show ? 'Нуух' : 'Харах'}</button>
          </span>
        </label>
        {error && <p className="msg bad" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy ? 'Шалгаж байна…' : 'Нэвтрэх'}</button>
        <p className="note">Зураг, сурагчийн мэдээлэл энэ компьютерээс гарахгүй.</p>
      </form>
    </main>
  );
}
