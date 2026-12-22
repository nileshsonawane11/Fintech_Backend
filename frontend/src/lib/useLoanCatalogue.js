import { useEffect, useState } from 'react';
import { FACTORY_LOANS, loadLoanCatalogue } from '../data/products.js';

// Only catalogue consumers subscribe. Concurrent mounts share one public GET.
export function useLoanCatalogue() {
  const [status, setStatus] = useState(FACTORY_LOANS.length ? 'ready' : 'loading');
  useEffect(() => {
    let active = true;
    loadLoanCatalogue().then(
      loans => { if (active) setStatus(loans.length ? 'ready' : 'empty'); },
      () => { if (active) setStatus('error'); }
    );
    return () => { active = false; };
  }, []);
  return status;
}
