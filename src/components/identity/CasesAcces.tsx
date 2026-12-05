import { ALL_PERMISSION_KEYS, PERMISSION_LABELS, caisseMelangee, type PermissionKey } from '@/lib/permissions';
import { Checkbox } from '@/components/ui/checkbox';

const ACCES_DU_TABLEAU_DE_BORD = ALL_PERMISSION_KEYS.filter(k => k !== 'cashier');

// ─── Cases d'accès : les sections du tableau de bord, puis la caisse à part ───
// « Caisse mobile » est exclusive (src/lib/permissions.ts, basculerPermission) :
// la cocher décoche le reste, cocher autre chose la décoche.
export const CasesAcces = ({ value, onToggle, disabled }: {
  value:    Set<PermissionKey>;
  onToggle: (key: PermissionKey) => void;
  disabled?: boolean;
}) => (
  <div className="space-y-2">
    {ACCES_DU_TABLEAU_DE_BORD.map(key => (
      <label key={key} className="flex items-center gap-2 text-sm cursor-pointer">
        <Checkbox checked={value.has(key)} onCheckedChange={() => onToggle(key)} disabled={disabled} />
        {PERMISSION_LABELS[key]}
      </label>
    ))}
    <div className="border-t pt-2">
      <label className="flex items-center gap-2 text-sm cursor-pointer">
        <Checkbox checked={value.has('cashier')} onCheckedChange={() => onToggle('cashier')} disabled={disabled} />
        {PERMISSION_LABELS.cashier}
      </label>
      <p className="text-xs text-muted-foreground mt-1 ml-6">
        Compte réservé à la caisse : ne se combine avec aucun autre accès.
      </p>
      {caisseMelangee(Array.from(value)) && (
        <p className="text-xs text-amber-700 mt-1 ml-6">
          Ce compte a la caisse ET d'autres accès : il ne voit que la caisse. Gardez l'un ou l'autre.
        </p>
      )}
    </div>
  </div>
);
