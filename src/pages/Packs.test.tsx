import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import Packs from './Packs';
import { accesPacks, menuPourMode } from '@/lib/modeGestion';
import { WHATSAPP_NUMERO } from '@/lib/contact';

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ school: { name: 'École Test' } }) }));

const total = () => screen.getByTestId('pack-total').textContent;
const lien = () => screen.getByRole('link', { name: 'Demander un devis sur WhatsApp' }).getAttribute('href')!;

describe('rubrique Packs : Pack Examen blanc', () => {
  it('la correction n\'est jamais cochée d\'office', () => {
    render(<Packs />);
    expect(screen.getByRole('checkbox', { name: 'Correction des copies' })).not.toBeChecked();
    expect(total()).toBe('40 000 FCFA');
  });

  it('cocher et changer le nombre d\'élèves met à jour le total et le message', () => {
    render(<Packs />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Impression et livraison' }));
    fireEvent.change(screen.getByLabelText('Élèves'), { target: { value: '120' } });
    expect(total()).toBe('160 000 FCFA');
    expect(lien()).toContain(`wa.me/${WHATSAPP_NUMERO}`);
    expect(decodeURIComponent(lien())).toContain('École : École Test');
    expect(decodeURIComponent(lien())).toContain('Total estimé : 160 000 FCFA');
  });

  it('sans aucune option, on ne peut pas demander de devis', () => {
    render(<Packs />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sujets nouveaux' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Corrigés et barèmes' }));
    expect(total()).toBe('0 FCFA');
    expect(screen.getByRole('button', { name: 'Demander un devis sur WhatsApp' })).toBeDisabled();
  });

  it('un champ vidé ne casse pas le calcul', () => {
    render(<Packs />);
    const eleves = screen.getByLabelText('Élèves');
    fireEvent.change(eleves, { target: { value: '' } });
    expect(total()).toBe('40 000 FCFA');
    fireEvent.blur(eleves);
    expect(eleves).toHaveValue(1);
  });
});

describe('accès à la rubrique Packs', () => {
  it('directeur d\'une école classique seulement', () => {
    expect(accesPacks({}, 'admin')).toBe(true);
    expect(accesPacks({}, 'staff')).toBe(false);
    expect(accesPacks({ management_mode: 'formation_pro' }, 'admin')).toBe(false);
    expect(accesPacks(null, 'admin')).toBe(false);
  });

  it('figure dans le menu de gauche quand l\'accès est ouvert', () => {
    expect(menuPourMode('classique', { packs: true }).some(i => i.url === '/packs')).toBe(true);
    expect(menuPourMode('classique').some(i => i.url === '/packs')).toBe(false);
  });
});
