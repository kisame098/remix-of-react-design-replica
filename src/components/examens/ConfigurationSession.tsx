import { useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import { useSchool } from '@/contexts/SchoolContext';
import type { SessionExamen } from '@/hooks/useExamensNationaux';
import { LIBELLE_EXAMEN } from '@/lib/examens';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { toast } from '@/hooks/use-toast';
import type { DonneesSession } from './infosCandidat';

// ═══════════════════════════════════════════════════════════════════════════
// CONFIGURATION D'UNE SESSION — réglée depuis le module lui-même.
// Les examens blancs : parmi les examens internes de l'année (périodes de type
// « examen » de Gestion des notes), lesquels comptent comme examen blanc. Ils
// pèseront dans les prévisions (étape suivante) ; rien n'est coché d'office.
// ═══════════════════════════════════════════════════════════════════════════

export const ConfigurationSession = ({ session, donnees }: { session: SessionExamen; donnees: DonneesSession }) => {
  const { gradePeriods } = useSchool();
  const examens = gradePeriods
    .filter(p => p.type === 'exam' && p.academicYearLabel === session.anneeScolaire)
    .sort((a, b) => a.ordering - b.ordering);
  const [choisis, setChoisis] = useState<string[]>(session.reglages.examensBlancs);
  const [enCours, setEnCours] = useState(false);
  const change = JSON.stringify([...choisis].sort()) !== JSON.stringify([...session.reglages.examensBlancs].sort());

  const enregistrer = async () => {
    setEnCours(true);
    try {
      await donnees.modifierReglages({ ...session.reglages, examensBlancs: choisis });
      toast({ title: 'Configuration enregistrée' });
    } catch (e) {
      toast({ title: 'Non enregistrée', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setEnCours(false);
    }
  };

  return (
    <div className="p-6 space-y-4 max-w-3xl">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Configuration</h2>
        <p className="text-sm text-muted-foreground">Réglages propres à « {session.nom} ».</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Examens blancs</CardTitle>
          <CardDescription>
            Cochez les examens internes de {session.anneeScolaire} qui servent d'examen blanc du {LIBELLE_EXAMEN[session.type]}.
            Ils compteront dans les prévisions de réussite.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {examens.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Aucun examen interne pour {session.anneeScolaire}. Créez-en un dans Gestion des notes (période de type « Examen »).
            </p>
          ) : examens.map(p => (
            <label key={p.id} className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={choisis.includes(p.id)}
                onCheckedChange={v => setChoisis(prev => v === true ? [...prev, p.id] : prev.filter(x => x !== p.id))}
              />
              {p.name}
            </label>
          ))}
          <div className="flex justify-end">
            <Button className="gap-2" onClick={enregistrer} disabled={!change || enCours}>
              {enCours ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Enregistrer
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
