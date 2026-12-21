'use client';

import { ToastContainer } from 'react-toastify';

export function Toaster() {
  return <ToastContainer position="bottom-right" theme="light" autoClose={ 4000 } hideProgressBar newestOnTop />;
}
