import { useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { apiRequest, bootstrapCsrf, setCsrfToken } from '../../services/api.js';
import { getErrorMessage } from '../../services/format.js';

export default function LoginPage({ onAuthenticated }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      await bootstrapCsrf();
      const result = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password })
      });
      setCsrfToken(result.csrfToken);
      onAuthenticated(result.item);
    } catch (requestError) {
      setPassword('');
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-brand"><span className="login-brand__icon"><Icon name="flask" size={24} /></span><strong>LabRescue</strong></div>
        <span className="section-kicker">LABORATORY OPERATIONS</span>
        <h1 id="login-title">Administrator sign in</h1>
        <p>Sign in to manage equipment, fault reports and maintenance analytics.</p>
        <form className="login-form" onSubmit={submit}>
          {error && <div className="form-error" role="alert">{error}</div>}
          <label>Username<input autoComplete="username" disabled={loading} onChange={(event) => setUsername(event.target.value)} required value={username} /></label>
          <label>Password<input autoComplete="current-password" disabled={loading} onChange={(event) => setPassword(event.target.value)} required type="password" value={password} /></label>
          <button className="button button--primary" disabled={loading} type="submit">{loading ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </section>
    </main>
  );
}
