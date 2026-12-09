import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Loader2, Check, AlertCircle, Users } from 'lucide-react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

// ─── Saisie d'une ligne élémentaire (CI-CM2) — vue professeur ───────────────
// En élémentaire, l'admin assigne le prof aux lignes du barème
// (elementary_class_lines.teacher_id), pas aux matières du secondaire.
// Une note = des points sur le barème de la ligne (pas de devoirs ni coef.).

// Tables élémentaires absentes du type Database généré (cf. SchoolContext).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const sbElementary = supabase as any;

export interface LigneProf {
  id: string;
  name: string;
  pointMax: number;
  ordering: number;
  classId: string;
  className: string;
  periodId: string;
}

interface Eleve { id: string; firstName: string; lastName: string; }

interface Props {
  ligne: LigneProf | null;
  schoolId: string | undefined;
  anneeScolaire: string;
  nomPeriode: string | undefined;
  onClose: () => void;
}

export default function SaisieLigneElementaire({ ligne, schoolId, anneeScolaire, nomPeriode, onClose }: Props) {
  const [chargement, setChargement] = useState(false);
  const [eleves, setEleves] = useState<Eleve[]>([]);
  const [points, setPoints] = useState<Record<string, string>>({});
  const [etat, setEtat] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!ligne) return;
    let annule = false;
    setChargement(true);
    setEleves([]);
    setPoints({});
    setEtat('idle');
    (async () => {
      try {
        const [insc, notes] = await Promise.all([
          supabase.from('student_enrollments')
            .select('id, student_profiles(first_name,last_name)')
            .eq('class_id', ligne.classId)
            .eq('academic_year_label', anneeScolaire),
          sbElementary.from('elementary_grades')
            .select('student_enrollment_id,points_obtenus')
            .eq('line_id', ligne.id),
        ]);
        if (annule) return;
        const liste = (insc.data ?? [])
          .filter(e => e.student_profiles)
          .map(e => {
            const p = e.student_profiles as { first_name: string; last_name: string };
            return { id: e.id, firstName: p.first_name, lastName: p.last_name };
          })
          .sort((a, b) => a.lastName.localeCompare(b.lastName));
        setEleves(liste);
        const parEleve: Record<string, string> = {};
        for (const g of (notes.data ?? []) as { student_enrollment_id: string; points_obtenus: number | null }[]) {
          if (g.points_obtenus != null) parEleve[g.student_enrollment_id] = String(g.points_obtenus);
        }
        setPoints(parEleve);
      } finally {
        if (!annule) setChargement(false);
      }
    })();
    return () => { annule = true; };
  }, [ligne, anneeScolaire]);

  useEffect(() => () => { if (minuterie.current) clearTimeout(minuterie.current); }, []);

  const enregistrer = async (ligneId: string, valeurs: Record<string, string>, liste: Eleve[]) => {
    if (!schoolId) return;
    setEtat('saving');
    try {
      const rows = liste.map(e => ({
        school_id: schoolId,
        line_id: ligneId,
        student_enrollment_id: e.id,
        points_obtenus: valeurs[e.id] ? Number(valeurs[e.id]) : null,
        updated_at: new Date().toISOString(),
      }));
      const { error } = await sbElementary.from('elementary_grades')
        .upsert(rows, { onConflict: 'school_id,line_id,student_enrollment_id' });
      if (error) throw error;
      setEtat('saved');
    } catch {
      setEtat('error');
    }
  };

  const modifier = (eleveId: string, valeur: string) => {
    if (!ligne) return;
    if (valeur !== '' && (isNaN(Number(valeur)) || Number(valeur) < 0 || Number(valeur) > ligne.pointMax)) return;
    const suivant = { ...points, [eleveId]: valeur };
    setPoints(suivant);
    if (minuterie.current) clearTimeout(minuterie.current);
    minuterie.current = setTimeout(() => enregistrer(ligne.id, suivant, eleves), 700);
  };

  const fermer = () => {
    if (minuterie.current) clearTimeout(minuterie.current);
    onClose();
  };

  return (
    <Dialog open={!!ligne} onOpenChange={(open) => !open && fermer()}>
      <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{ligne?.name}</DialogTitle>
          <DialogDescription className="flex items-center justify-between">
            <span>{ligne?.className} · {nomPeriode} · sur {ligne?.pointMax} points</span>
            <span className="text-xs">
              {etat === 'saving' && <span className="animate-pulse">Enregistrement...</span>}
              {etat === 'saved' && <span className="flex items-center gap-1 text-green-600"><Check className="h-3.5 w-3.5" />Enregistré</span>}
              {etat === 'error' && <span className="flex items-center gap-1 text-destructive"><AlertCircle className="h-3.5 w-3.5" />Erreur</span>}
            </span>
          </DialogDescription>
        </DialogHeader>

        {chargement ? (
          <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-blue-500" /></div>
        ) : eleves.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
            <Users className="h-8 w-8 text-muted-foreground/40" />
            Aucun élève dans cette classe
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="text-left py-2 pr-2 font-medium text-muted-foreground">Élève</th>
                <th className="text-center py-2 pl-1 font-medium text-muted-foreground">Points / {ligne?.pointMax}</th>
              </tr>
            </thead>
            <tbody>
              {eleves.map(e => (
                <tr key={e.id} className="border-b last:border-0">
                  <td className="py-1.5 pr-2">
                    <div className="font-medium leading-tight">{e.lastName}</div>
                    <div className="text-xs text-muted-foreground">{e.firstName}</div>
                  </td>
                  <td className="py-1.5 pl-1">
                    <Input
                      type="number" min="0" max={ligne?.pointMax} step="0.25"
                      aria-label={`Points de ${e.firstName} ${e.lastName}`}
                      className="w-20 text-center mx-auto h-8"
                      value={points[e.id] ?? ''}
                      onChange={ev => modifier(e.id, ev.target.value)}
                      placeholder="-"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </DialogContent>
    </Dialog>
  );
}
