import { describe, expect, it } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { basculerPermission, PERMISSION_LABELS, type PermissionKey } from '@/lib/permissions';
import { CasesAcces } from './CasesAcces';

// Les cases telles que le directeur les voit (création d'un compte et
// « Modifier les accès ») : « Caisse mobile » ne se coche jamais avec autre chose.
const Ecran = ({ depart = [] }: { depart?: PermissionKey[] }) => {
  const [acces, setAcces] = useState(new Set<PermissionKey>(depart));
  return <CasesAcces value={acces} onToggle={k => setAcces(prev => new Set(basculerPermission(Array.from(prev), k)))} />;
};
const caseDe = (k: PermissionKey) => screen.getByRole('checkbox', { name: PERMISSION_LABELS[k] });

describe('cases d\'accès du personnel', () => {
  it('cocher « Caisse mobile » décoche les accès déjà cochés', () => {
    render(<Ecran depart={['students', 'payments']} />);
    fireEvent.click(caseDe('cashier'));
    expect(caseDe('cashier')).toBeChecked();
    expect(caseDe('students')).not.toBeChecked();
    expect(caseDe('payments')).not.toBeChecked();
  });

  it('cocher un autre accès décoche « Caisse mobile »', () => {
    render(<Ecran depart={['cashier']} />);
    fireEvent.click(caseDe('payments'));
    expect(caseDe('payments')).toBeChecked();
    expect(caseDe('cashier')).not.toBeChecked();
  });

  it('un ancien compte caisse + autres accès est signalé, puis corrigé', () => {
    render(<Ecran depart={['cashier', 'students']} />);
    expect(screen.getByText(/il ne voit que la caisse/)).toBeInTheDocument();
    fireEvent.click(caseDe('students'));
    expect(screen.queryByText(/il ne voit que la caisse/)).not.toBeInTheDocument();
  });
});
