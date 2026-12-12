import { Users } from 'lucide-react'
import { BarList } from '@/components/departamentos/bar-list'

export interface PeopleProfile {
  men: number
  women: number
  genderUnknown: number
  ageBands: { label: string; value: number }[]
  ageUnknown: number
  kids: number
}

// Paleta categórica validada (azul / laranja); o laranja tem contraste
// baixo com o branco, por isso os números ficam sempre escritos ao lado.
const MEN = '#257de0'
const WOMEN = '#f47230'

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0)

/** Quem é a igreja: homens x mulheres e faixas etárias (de quem informou) */
export function PeopleProfileCard({ data }: { data: PeopleProfile }) {
  const known = data.men + data.women
  const ageKnown = data.ageBands.reduce((a, b) => a + b.value, 0)
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-base font-bold text-slate-900 flex items-center gap-2"><Users className="h-4 w-4 text-violet-600" /> Quem é a igreja</h2>
      <p className="text-xs text-slate-500 mb-4">Pessoas ativas no sistema, a partir do que cada uma informou nos cadastros.</p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Homens x mulheres */}
        <div>
          <p className="text-sm font-semibold text-slate-800 mb-2">Homens e mulheres</p>
          <div className="grid grid-cols-2 gap-2 mb-3">
            {[{ label: 'Homens', n: data.men, color: MEN }, { label: 'Mulheres', n: data.women, color: WOMEN }].map(g => (
              <div key={g.label} className="rounded-xl border border-slate-200 p-3">
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: g.color }} aria-hidden /> {g.label}
                </p>
                <p className="text-2xl font-extrabold tabular-nums text-slate-900">{g.n}</p>
                <p className="text-xs text-slate-500">{pct(g.n, known)}% de quem informou</p>
              </div>
            ))}
          </div>
          {known > 0 && (
            <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded" role="img"
              aria-label={`Homens ${data.men} (${pct(data.men, known)}%), Mulheres ${data.women} (${pct(data.women, known)}%)`}>
              {data.men > 0 && <span title={`Homens: ${data.men} (${pct(data.men, known)}%)`} className="h-full rounded-l" style={{ width: `${pct(data.men, known)}%`, background: MEN }} />}
              {data.women > 0 && <span title={`Mulheres: ${data.women} (${pct(data.women, known)}%)`} className="h-full rounded-r flex-1" style={{ background: WOMEN }} />}
            </div>
          )}
          <p className="text-[11px] text-slate-400 mt-2">
            {data.genderUnknown > 0 ? `${data.genderUnknown} sem sexo informado.` : 'Todos informaram.'}
            {data.kids > 0 && ` · Além disso, ${data.kids} ${data.kids === 1 ? 'criança' : 'crianças'} (até 11 anos) cadastradas pelos pais.`}
          </p>
        </div>

        {/* Faixa etária */}
        <div>
          <p className="text-sm font-semibold text-slate-800 mb-2">Faixa etária</p>
          <BarList items={data.ageBands.map(b => ({ key: b.label, label: b.label, value: b.value, hint: `${b.label}: ${b.value} (${pct(b.value, ageKnown)}%)` }))} emptyText="Ninguém informou a data de nascimento ainda." />
          <p className="text-[11px] text-slate-400 mt-2">{data.ageUnknown > 0 ? `${data.ageUnknown} sem data de nascimento.` : 'Todos informaram.'}</p>
        </div>
      </div>
    </div>
  )
}
