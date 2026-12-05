import { beforeAll, describe, expect, it, vi } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

// ════════════════════════════════════════════════════════════════════════════
// L'année d'un livret : l'établissement part du nom de notre école ; la classe
// se CHOISIT dans le Cursus (même écriture pour tous) et apporte ses
// disciplines et leurs coefficients ; « Autre » permet de l'écrire.
// ════════════════════════════════════════════════════════════════════════════

beforeAll(() => {
  if (!Element.prototype.hasPointerCapture) Element.prototype.hasPointerCapture = () => false;
  if (!Element.prototype.releasePointerCapture) Element.prototype.releasePointerCapture = () => {};
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
});

vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ school: { id: 'e', name: 'Lycée Sainte Anne' } }) }));

import { EditeurAnnee } from './EditeurAnnee';
import { anneeVide, type AnneeCursus } from '@/lib/examens';
import type { ProgrammeCursus } from '@/lib/examensProgramme';

const programmes: ProgrammeCursus[] = [
  { cle: 'L', libelle: '2nde L', serie: 'L', matieres: [{ matiere: 'Français', coefficient: 5 }, { matiere: 'Mathématiques', coefficient: 2 }] },
  { cle: 'S', libelle: '2nde S', serie: 'S', matieres: [{ matiere: 'Mathématiques', coefficient: 5 }, { matiere: 'Physique-Chimie', coefficient: 4 }] },
];
const annee = (o: Partial<AnneeCursus> = {}): AnneeCursus => ({
  ...anneeVide({ anneeScolaire: '2024-2025', niveau: '2nde', nbPeriodes: 2, matieres: programmes[0].matieres, serie: 'L' }), ...o,
});
const afficher = (a: AnneeCursus, onEnregistrer = vi.fn().mockResolvedValue(undefined)) =>
  render(<EditeurAnnee titre="Saisir" annee={a} programmes={programmes} seuil={10} onEnregistrer={onEnregistrer} onFermer={vi.fn()} />);
const disciplines = () => screen.getAllByRole('row').slice(1, -1).map(r => {
  const [nom, coef] = within(r).getAllByRole('textbox') as HTMLInputElement[];
  return [nom.value, coef.value];
});

describe('Éditeur d\'une année du livret', () => {
  it('établissement = notre école par défaut ; classe = celle de sa série', () => {
    afficher(annee());
    expect(screen.getByDisplayValue('Lycée Sainte Anne')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Classe' })).toHaveTextContent('2nde L');
    expect(screen.queryByText(/Ajouter les matières du Cursus/)).not.toBeInTheDocument();
  });

  it('choisir une autre classe reprend ses disciplines et coefficients, en gardant les notes déjà tapées', async () => {
    const user = userEvent.setup();
    const a = annee();
    a.matieres[1].notes[0].note = 14; // Mathématiques, déjà notée
    afficher(a);
    await user.click(screen.getByRole('combobox', { name: 'Classe' }));
    await user.click(await screen.findByRole('option', { name: '2nde S' }));
    // Français (vide, hors programme) disparaît ; Mathématiques garde sa note et prend le coef. 5.
    expect(disciplines()).toEqual([['Mathématiques', '5'], ['Physique-Chimie', '4']]);
    expect(screen.getByDisplayValue('14,00')).toBeInTheDocument();
  });

  it('« Autre » : la classe s\'écrit à la main, et s\'enregistre', async () => {
    const user = userEvent.setup();
    const onEnregistrer = vi.fn().mockResolvedValue(undefined);
    afficher(annee(), onEnregistrer);
    await user.click(screen.getByRole('combobox', { name: 'Classe' }));
    await user.click(await screen.findByRole('option', { name: 'Autre (à écrire)' }));
    await user.type(screen.getByLabelText('Nom de la classe'), '2nde L\'2');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(onEnregistrer).toHaveBeenCalledTimes(1));
    expect(onEnregistrer.mock.calls[0][0]).toMatchObject({ classe: '2nde L\'2', etablissement: 'Lycée Sainte Anne' });
  });

  it('une année déjà saisie garde son établissement et sa classe écrite', () => {
    afficher(annee({ etablissement: 'CEM Kennedy', classe: '2nde L1' }));
    expect(screen.getByDisplayValue('CEM Kennedy')).toBeInTheDocument();
    expect(screen.getByLabelText('Nom de la classe')).toHaveValue('2nde L1');
  });
});
