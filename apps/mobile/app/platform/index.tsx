import { Redirect } from 'expo-router';
import { useAuth } from '../../src/state/auth';

/** Platform users land on their own screen: admins on the review queue, partners on their business. */
export default function PlatformHome() {
  const isAdmin = useAuth((s) => s.isPlatformAdmin);
  return <Redirect href={isAdmin ? '/platform/admin' : '/platform/partner'} />;
}
