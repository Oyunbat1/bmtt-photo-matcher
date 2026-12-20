'use client';
import { useState } from 'react';

export default function Login() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError('');
    const f = new FormData(e.currentTarget);
    const res = await fetch('/api/login', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ user: f.get('user'), password: f.get('password') }),
    }).catch(() => null);
    if (res?.ok) { window.location.href = '/'; return; }
    setError((await res?.json().catch(() => null))?.error || 'Сервертэй холбогдож чадсангүй.');
    setBusy(false);
  }

  return (
    <main className="login">
      <form className="card" onSubmit={submit}>
        <p className="eyebrow">БМТТ · 2-р сургууль</p>
        <h1>Зураг тааруулагч</h1>
        <label>Нэвтрэх нэр<input name="user" autoComplete="username" required autoFocus /></label>
        <label>Нууц үг<input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p className="msg bad" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>{busy ? 'Шалгаж байна…' : 'Нэвтрэх'}</button>
        <p className="note">Зураг, сурагчийн мэдээлэл энэ компьютерээс гарахгүй.</p>
      </form>
    </main>
  );
}
