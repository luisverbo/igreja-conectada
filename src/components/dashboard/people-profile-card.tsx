'use client'

import { useState } from 'react'
import { Users } from 'lucide-react'
import { BarList } from '@/components/departamentos/bar-list'

export interface PeopleProfile {
  men: number
  women: number
  genderUnknown: number
  ageBands: { label: string; value: number }[]
  ageUnknown: number
  /** Faixas etárias só dos homens / só das mulheres (ao tocar no sexo) */
  byGender: Record<'M' | 'F', { bands: { label: string; value: number }[]; unknown: number }>
  kids: number
}

// Paleta categórica validada (azul / laranja); o laranja tem contraste
// baixo com o branco, por isso os números ficam sempre escritos ao lado.
const MEN = '#257de0'
const WOMEN = '#f47230'

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0)

/** Quem é a igreja: homens x mulheres e faixas etárias (de quem informou) */
export function PeopleProfileCard({ data }: { data: PeopleProfile }) {
  // Tocar em Homens/Mulheres filtra a faixa etária por aquele sexo
  const [sex, setSex] = useState<'M' | 'F' | null>(null)
  const known = data.men + data.women
  const bands = sex ? data.byGender[sex].bands : data.ageBands
  const ageUnknown = sex ? data.byGender[sex].unknown : data.ageUnknown
  const ageKnown = bands.reduce((a, b) => a + b.value, 0)
  const sexLabel = sex === 'M' ? 'Homens' : sex === 'F' ? 'Mulheres' : null
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-base font-bold text-slate-900 flex items-center gap-2"><Users className="h-4 w-4 text-violet-600" /> Quem é a igreja</h2>
      <p className="text-xs text-slate-500 mb-4">Pessoas ativas no sistema, a partir do que cada uma informou nos cadastros.</p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Homens x mulheres */}
        <div>
          <p className="text-sm font-semibold text-slate-800 mb-2">Homens e mulheres <span className="font-normal text-xs text-slate-400">· toque para ver a idade</span></p>
          <div className="grid grid-cols-2 gap-2 mb-3">
            {([{ key: 'M', label: 'Homens', n: data.men, color: MEN }, { key: 'F', label: 'Mulheres', n: data.women, color: WOMEN }] as const).map(g => (
              <button key={g.label} type="button" aria-pressed={sex === g.key}
                onClick={() => setSex(s => (s === g.key ? null : g.key))}
                className={`rounded-xl border-2 p-3 text-left transition-colors ${sex === g.key ? 'bg-slate-50' : 'border-slate-200 hover:border-slate-300'}`}
                style={sex === g.key ? { borderColor: g.color } : undefined}>
                <p className="flex items-center gap-1.5 text-xs text-slate-500">
                  <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: g.color }} aria-hidden /> {g.label}
                </p>
                <p className="text-2xl font-extrabold tabular-nums text-slate-900">{g.n}</p>
                <p className="text-xs text-slate-500">{pct(g.n, known)}% de quem informou</p>
              </button>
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
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="text-sm font-semibold text-slate-800">
              Faixa etária{sexLabel && <> — <span style={{ color: sex === 'M' ? MEN : WOMEN }}>●</span> {sexLabel}</>}
            </p>
            {sex && (
              <button type="button" onClick={() => setSex(null)} className="rounded-full border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50">
                Ver todos
              </button>
            )}
          </div>
          <BarList items={bands.map(b => ({ key: b.label, label: b.label, value: b.value, hint: `${sexLabel ? sexLabel + ' · ' : ''}${b.label}: ${b.value} (${pct(b.value, ageKnown)}%)` }))} emptyText="Ninguém informou a data de nascimento ainda." />
          <p className="text-[11px] text-slate-400 mt-2">{ageUnknown > 0 ? `${ageUnknown} ${sexLabel ? sexLabel.toLowerCase() + ' ' : ''}sem data de nascimento.` : 'Todos informaram.'}</p>
        </div>
      </div>
    </div>
  )
}
