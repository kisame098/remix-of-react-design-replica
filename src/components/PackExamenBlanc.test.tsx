import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import PackExamenBlanc from './PackExamenBlanc';
import { WHATSAPP_NUMERO } from '@/lib/contact';

const total = () => screen.getByTestId('pack-total').textContent;
const lien = () => screen.getByRole('link', { name: 'Demander un devis sur WhatsApp' }).getAttribute('href')!;

describe('section Pack Examen blanc', () => {
  it('la correction n\'est jamais cochée d\'office', () => {
    render(<PackExamenBlanc />);
    expect(screen.getByRole('checkbox', { name: 'Correction des copies' })).not.toBeChecked();
    expect(total()).toBe('40 000 FCFA');
  });

  it('cocher et changer le nombre d\'élèves met à jour le total et le message', () => {
    render(<PackExamenBlanc />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Impression et livraison' }));
    fireEvent.change(screen.getByLabelText('Élèves'), { target: { value: '120' } });
    expect(total()).toBe('160 000 FCFA');
    expect(lien()).toContain(`wa.me/${WHATSAPP_NUMERO}`);
    expect(decodeURIComponent(lien())).toContain('Total estimé : 160 000 FCFA');
  });

  it('sans aucune option, on ne peut pas demander de devis', () => {
    render(<PackExamenBlanc />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sujets nouveaux' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Corrigés et barèmes' }));
    expect(total()).toBe('0 FCFA');
    expect(screen.getByRole('button', { name: 'Demander un devis sur WhatsApp' })).toBeDisabled();
  });

  it('un champ vidé ne casse pas le calcul', () => {
    render(<PackExamenBlanc />);
    const eleves = screen.getByLabelText('Élèves');
    fireEvent.change(eleves, { target: { value: '' } });
    expect(total()).toBe('40 000 FCFA');
    fireEvent.blur(eleves);
    expect(eleves).toHaveValue(1);
  });
});
