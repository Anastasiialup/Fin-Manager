import { signOut } from 'lib/auth';

/** Завершує сесію, що посилається на неіснуючого користувача, і веде на сторінку входу. */
export async function GET() {
  await signOut({ redirectTo: '/login' });
}
