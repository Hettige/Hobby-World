import { api } from '../api.ts';
import { Field, Form } from '../ui.tsx';
import { Art } from '../art.tsx';
import type { User } from '../../../shared/constants.ts';

export const Login = ({ onLogin }: { onLogin: (u: User) => void }) => (
  <div className="staff signin">
    <div className="signin-card">
      <div className="signin-top">
        <img src="/logo.jpg" alt="R/C Hobby World" />
        <h1>PIT STOP</h1>
        <p>Shop console · staff only</p>
      </div>
      <div className="signin-form">
        <Form submit="Start shift" onSubmit={async (_, v) => onLogin(await api('/auth/login', 'POST', v))}>
          <Field label="Username"><input name="username" autoComplete="username" required autoFocus /></Field>
          <Field label="Password"><input name="password" type="password" autoComplete="current-password" required /></Field>
        </Form>
        <a href="/">← Back to the online store</a>
      </div>
    </div>
    <div className="track-scene" aria-hidden="true"><span><Art kind="drift" /></span></div>
  </div>
);
