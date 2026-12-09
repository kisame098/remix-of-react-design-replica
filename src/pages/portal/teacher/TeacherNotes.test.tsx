import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// Prof du primaire : l'admin l'assigne aux lignes du barème
// (elementary_class_lines), pas aux matières. Il doit les voir et y saisir.

const donnees: Record<string, unknown[]> = {};
const upserts: { table: string; rows: unknown[] }[] = [];

function chaine(table: string) {
  const res = { data: donnees[table] ?? [], error: null };
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order']) q[m] = () => q;
  q.maybeSingle = () => Promise.resolve({ data: null, error: null });
  q.upsert = (rows: unknown[]) => { upserts.push({ table, rows }); return Promise.resolve({ error: null }); };
  q.then = (ok: (v: unknown) => unknown) => Promise.resolve(res).then(ok);
  return q;
}

vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: (t: string) => chaine(t) } }));
vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ schoolAccount: { schoolId: 'ecole-1', teacherEnrollmentId: 'prof-1' } }),
}));

import TeacherNotes from './TeacherNotes';

beforeEach(() => {
  upserts.length = 0;
  donnees.grade_periods = [{ id: 'p1', name: '1er trimestre', ordering: 1, type: 'trimestre', academic_year_label: '2026-2027' }];
  donnees.subjects = [];
  donnees.elementary_class_lines = [{
    id: 'l1', name: 'Dictée', point_max: 10, ordering: 1, class_id: 'c1', period_id: 'p1', classes: { name: 'CE2 A' },
  }];
  donnees.student_enrollments = [{ id: 'e1', student_profiles: { first_name: 'Awa', last_name: 'DIOP' } }];
  donnees.elementary_grades = [];
});

describe('TeacherNotes — élémentaire', () => {
  it('affiche les lignes assignées au prof au lieu de « Aucune matière assignée »', async () => {
    render(<TeacherNotes />);
    expect(await screen.findByText('Dictée')).toBeInTheDocument();
    expect(screen.getByText('CE2 A · sur 10 points')).toBeInTheDocument();
    expect(screen.queryByText('Aucune matière assignée')).not.toBeInTheDocument();
  });

  it('enregistre les points saisis, sans dépasser le barème', async () => {
    render(<TeacherNotes />);
    fireEvent.click(await screen.findByText('Dictée'));
    const champ = await screen.findByLabelText('Points de Awa DIOP');
    fireEvent.change(champ, { target: { value: '12' } });
    expect(champ).toHaveValue(null);
    fireEvent.change(champ, { target: { value: '8.5' } });
    await waitFor(() => expect(upserts).toHaveLength(1), { timeout: 2000 });
    expect(upserts[0]).toEqual({
      table: 'elementary_grades',
      rows: [expect.objectContaining({ school_id: 'ecole-1', line_id: 'l1', student_enrollment_id: 'e1', points_obtenus: 8.5 })],
    });
  });

  it('garde le message quand rien n’est assigné', async () => {
    donnees.elementary_class_lines = [];
    render(<TeacherNotes />);
    expect(await screen.findByText('Aucune matière assignée')).toBeInTheDocument();
  });
});
