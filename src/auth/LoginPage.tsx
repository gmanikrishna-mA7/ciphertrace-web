import { AuthLayout } from './AuthLayout';
import { LoginForm } from './LoginForm';
import type { LoginGateway } from './loginGateway';

export function LoginPage({ gateway }: { gateway?: LoginGateway } = {}) {
  return (
    <AuthLayout headline={<>Trust begins<br />with <em>identity.</em></>}
      description="Secure access to your CipherTrace workspace.">
      <LoginForm gateway={gateway} />
    </AuthLayout>
  );
}
