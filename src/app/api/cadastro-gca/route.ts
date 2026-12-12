import { NextRequest, NextResponse, after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { geocodeAddress } from '@/lib/geocode'

const onlyDigits = (s: string) => (s || '').replace(/\D/g, '')

/** Últimos 8 dígitos — ignora DDD, 9º dígito e formatação na comparação */
const phoneKey = (s: string) => onlyDigits(s).slice(-8)

const normName = (s: string) =>
  (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * Cadastro público de membro de GCA.
 * - gcaToken: link fixo de um GCA (o líder manda no grupo dele)
 * - churchToken + discipleshipId: link geral, a pessoa escolheu o GCA
 *
 * Reaproveita o cadastro se a pessoa já existir (telefone ou nome) e
 * vincula ao GCA. Se ela já está ativa em OUTRO GCA, não transfere
 * sozinha: abre uma solicitação de transferência para a gestão aprovar.
 */
export async function POST(req: NextRequest) {
  const body = await req.json()
  const full_name: string = (body.full_name || '').trim()
  const phone: string = (body.phone || '').trim()
  if (!full_name || phoneKey(phone).length < 8) {
    return NextResponse.json({ error: 'Informe seu nome e um WhatsApp válido.' }, { status: 400 })
  }
  // Sexo e data de nascimento são obrigatórios no link do GCA
  if (body.gender !== 'M' && body.gender !== 'F') {
    return NextResponse.json({ error: 'Informe o sexo.' }, { status: 400 })
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.birth_date || '') || new Date(body.birth_date) > new Date()) {
    return NextResponse.json({ error: 'Informe uma data de nascimento válida.' }, { status: 400 })
  }

  const supabase = createAdminClient()

  // ── Resolve o GCA (a igreja vem SEMPRE do GCA validado) ──
  let gca: { id: string; name: string; church_id: string; status: string } | null = null
  if (body.gcaToken) {
    const { data } = await supabase
      .from('discipleships')
      .select('id, name, church_id, status')
      .eq('signup_token', body.gcaToken)
      .maybeSingle()
    gca = data
  } else if (body.churchToken && body.discipleshipId) {
    const { data: church } = await supabase
      .from('churches').select('id').eq('gca_signup_token', body.churchToken).maybeSingle()
    if (church) {
      const { data } = await supabase
        .from('discipleships')
        .select('id, name, church_id, status')
        .eq('id', body.discipleshipId)
        .eq('church_id', church.id)
        .maybeSingle()
      gca = data
    }
  }
  if (!gca || gca.status !== 'ativo') {
    return NextResponse.json({ error: 'GCA não encontrado ou inativo.' }, { status: 404 })
  }
  const churchId = gca.church_id

  // ── Encontra a pessoa: telefone primeiro, depois nome exato ──
  const { data: candidates } = await supabase
    .from('people')
    .select('id, full_name, phone, status')
    .eq('church_id', churchId)
    .limit(10000)

  const key = phoneKey(phone)
  const byPhone = (candidates || []).filter(p => p.phone && phoneKey(p.phone) === key)
  // Mesmo telefone pode ser de família: prefira quem tem o mesmo nome
  let person =
    byPhone.find(p => normName(p.full_name) === normName(full_name)) ||
    (byPhone.length === 1 ? byPhone[0] : undefined) ||
    (candidates || []).find(p => normName(p.full_name) === normName(full_name) && !p.phone)

  // 'antigo' = membro antigo, do tempo em que não havia o curso: não precisa fazer
  const nm: 'sim' | 'fazendo' | 'nao' | 'antigo' = ['sim', 'fazendo', 'nao', 'antigo'].includes(body.nm) ? body.nm : 'nao'
  const nmOk = nm === 'sim' || nm === 'antigo'

  const street = [body.address?.trim(), body.number?.trim()].filter(Boolean).join(', ')
  const fullAddress = [street, body.complement?.trim()].filter(Boolean).join(' - ') || null
  const addressFields = {
    address: fullAddress,
    neighborhood: body.neighborhood?.trim() || null,
    city: body.city?.trim() || null,
    state: body.state?.trim()?.toUpperCase() || null,
  }
  const gender = body.gender === 'M' || body.gender === 'F' ? body.gender : null

  // Estado civil, RHEMA e cônjuge
  const marital = ['solteiro', 'casado', 'divorciado', 'viuvo'].includes(body.marital_status) ? body.marital_status : null
  const married = marital === 'casado'
  const rhema: string | null = ['formado', 'cursando', 'nao'].includes(body.rhema) ? body.rhema : null
  // Departamentos em que serve: lista (vazia = não serve); sem resposta = não mexe
  const servesDepartments: string[] | null = Array.isArray(body.serves_departments)
    ? [...new Set<string>(body.serves_departments.map((d: unknown) => String(d || '').trim().slice(0, 60)).filter(Boolean))].slice(0, 6)
    : null
  // Casal participa junto do GCA (não existe "outro GCA"): nome e telefone
  // do cônjuge só vêm quando ele(a) participa — servem para o vínculo
  const spouseInGca: string | null = married && ['mesmo_gca', 'nao_participa'].includes(body.spouse_in_gca) ? body.spouse_in_gca : null
  const spouseJoins = spouseInGca === 'mesmo_gca'
  const spouseName: string | null = spouseJoins ? (String(body.spouse_name || '').trim().slice(0, 120) || null) : null
  const spousePhone: string | null = spouseJoins && phoneKey(body.spouse_phone || '').length >= 8 ? String(body.spouse_phone).trim() : null

  // Filhos informados no formulário (não viram membros do GCA)
  const children: { full_name: string; birth_date: string | null; gender: 'M' | 'F' | null }[] =
    (Array.isArray(body.children) ? body.children : [])
      .slice(0, 15)
      .map((c: any) => ({
        full_name: String(c?.full_name || '').trim().slice(0, 120),
        birth_date: /^\d{4}-\d{2}-\d{2}$/.test(c?.birth_date || '') ? c.birth_date : null,
        gender: c?.gender === 'M' || c?.gender === 'F' ? c.gender : null,
      }))
      .filter((c: { full_name: string }) => c.full_name)

  if (person) {
    // Atualiza com o que a pessoa acabou de informar (dados mais recentes)
    const update: Record<string, unknown> = { phone }
    if (fullAddress || addressFields.neighborhood) Object.assign(update, addressFields)
    if (body.birth_date) update.birth_date = body.birth_date
    if (gender) update.gender = gender
    if (marital) update.marital_status = marital
    // Só avança o status — nunca rebaixa quem já está mais adiante
    if (nmOk && ['novo', 'em_novos_membros', 'concluiu_novos_membros'].includes(person.status)) {
      update.status = 'em_discipulado'
    }
    await supabase.from('people').update(update).eq('id', person.id).eq('church_id', churchId)
  } else {
    const { data: created, error } = await supabase
      .from('people')
      .insert({
        church_id: churchId,
        full_name,
        phone,
        ...addressFields,
        birth_date: body.birth_date || null,
        gender,
        marital_status: marital,
        origin: 'veio_de_outra_igreja',
        // Quem ainda não fez NM aparece no radar para ser encaminhado ao curso
        status: nmOk ? 'em_discipulado' : nm === 'fazendo' ? 'em_novos_membros' : 'novo',
      })
      .select('id, full_name, phone, status')
      .single()
    if (error || !created) {
      return NextResponse.json({ error: 'Erro ao salvar seu cadastro. Tente novamente.' }, { status: 500 })
    }
    person = created
    await supabase.from('journey_events').insert({
      person_id: created.id,
      event_type: 'cadastrado',
      description: `Cadastrou-se pelo link do GCA ${gca.name}`,
      reference_type: 'discipulado',
      reference_id: gca.id,
    })
  }
  const personId = person!.id

  // ── Vínculo com o GCA ──
  const { data: memberships } = await supabase
    .from('discipleship_members')
    .select('discipleship_id, status')
    .eq('person_id', personId)
    .neq('status', 'inativo')

  const already = memberships?.some(m => m.discipleship_id === gca!.id)
  const other = memberships?.find(m => m.discipleship_id !== gca!.id)

  let result: 'vinculado' | 'ja_vinculado' | 'transferencia_solicitada' = 'vinculado'

  if (already) {
    result = 'ja_vinculado'
  } else if (other) {
    // Já está em outro GCA → a gestão decide (mesma regra do encaminhamento)
    const { data: pending } = await supabase
      .from('gca_requests')
      .select('id')
      .eq('person_id', personId)
      .eq('target_discipleship_id', gca.id)
      .eq('status', 'pendente')
      .maybeSingle()
    if (!pending) {
      await supabase.from('gca_requests').insert({
        church_id: churchId,
        person_id: personId,
        target_discipleship_id: gca.id,
        from_discipleship_id: other.discipleship_id,
        request_type: 'transferencia',
        reason: 'A própria pessoa se cadastrou pelo link deste GCA',
      })
    }
    result = 'transferencia_solicitada'
  } else {
    const { error: memberError } = await supabase
      .from('discipleship_members')
      .upsert(
        { discipleship_id: gca.id, person_id: personId, status: 'ativo' },
        { onConflict: 'discipleship_id,person_id' }
      )
    if (memberError) {
      return NextResponse.json({ error: 'Erro ao vincular ao GCA. Tente novamente.' }, { status: 500 })
    }
    await supabase.from('journey_events').insert({
      person_id: personId,
      event_type: 'entrou_discipulado',
      description: `Entrou no GCA ${gca.name} (cadastro pelo link)${nm === 'antigo' ? ' — membro antigo, dispensado de Novos Membros' : nm !== 'sim' ? ` — informou que ${nm === 'fazendo' ? 'está fazendo' : 'ainda não fez'} Novos Membros` : ''}`,
      reference_type: 'discipulado',
      reference_id: gca.id,
    })
  }

  // ── RHEMA e cônjuge (colunas da migration 013) — em update separado:
  //    se o SQL ainda não foi aplicado, o cadastro do adulto não quebra.
  let spouseLinkedName: string | null = null
  try {
    const extra: Record<string, unknown> = {}
    if (rhema) extra.rhema_status = rhema
    if (servesDepartments) extra.serves_departments = servesDepartments
    if (marital) {
      extra.spouse_name = spouseName
      extra.spouse_phone = spousePhone
      extra.spouse_in_gca = spouseInGca
      if (!married) extra.spouse_id = null
    }
    if (Object.keys(extra).length) {
      await supabase.from('people').update(extra).eq('id', personId)
    }
    if (spouseJoins) spouseLinkedName = await linkSpouse(supabase, {
      churchId, gcaId: gca.id, personId, myName: full_name, myPhone: phone, spouseName, spousePhone,
    })
  } catch { /* segue o cadastro */ }

  // ── Departamentos marcados no link: já entra na equipe (os escritos à
  //    mão viram sugestão para a liderança confirmar)
  const deptIds: string[] = (Array.isArray(body.department_ids) ? body.department_ids : []).filter((x: unknown) => typeof x === 'string').slice(0, 20)
  if (deptIds.length > 0) {
    try {
      const { data: valid } = await supabase.from('departments').select('id').eq('church_id', churchId).in('id', deptIds)
      if (valid?.length) {
        await supabase.from('department_members').upsert(
          valid.map(d => ({ department_id: d.id, person_id: personId, church_id: churchId, source: 'gca' })),
          { onConflict: 'department_id,person_id', ignoreDuplicates: true },
        )
      }
    } catch { /* segue o cadastro */ }
  }

  // ── Filhos: atualiza quem já existe (mesmo nome) e acrescenta os novos.
  //    Nunca apaga — se pai e mãe preencherem, cada um fica com os seus.
  //    Falha aqui não pode derrubar o cadastro do adulto.
  if (children.length > 0) {
    try {
      const { data: existing } = await supabase
        .from('person_children')
        .select('id, full_name')
        .eq('parent_id', personId)
      const byName = new Map((existing || []).map(c => [normName(c.full_name), c.id]))
      for (const c of children) {
        const id = byName.get(normName(c.full_name))
        if (id) {
          await supabase.from('person_children')
            .update({ birth_date: c.birth_date, gender: c.gender, updated_at: new Date().toISOString() })
            .eq('id', id)
        } else {
          await supabase.from('person_children')
            .insert({ church_id: churchId, parent_id: personId, ...c })
          byName.set(normName(c.full_name), 'novo')
        }
      }
    } catch { /* tabela ainda não criada / erro pontual — segue o cadastro */ }
  }

  // Posição no mapa — depois da resposta, para não deixar a pessoa esperando
  //    O CEP manda: é ele que segura a posição na rua certa
  const cep = String(body.cep || '').replace(/\D/g, '')
  if (cep.length === 8 || (addressFields.city && (addressFields.address || addressFields.neighborhood))) {
    after(async () => {
      const geo = await geocodeAddress({ ...addressFields, cep })
      if (geo.found) {
        await supabase.from('people')
          .update({ latitude: geo.lat, longitude: geo.lng })
          .eq('id', personId)
      }
    })
  }

  return NextResponse.json({ ok: true, result, gcaName: gca.name, spouseLinkedName })
}

const firstName = (s: string | null | undefined) => normName(s || '').split(' ')[0] || ''

/**
 * Liga a pessoa ao cônjuge (dos dois lados). Quem se cadastra primeiro
 * deixa o nome do cônjuge guardado; quando o outro se cadastrar, o
 * vínculo é feito sozinho. Procura, nesta ordem:
 *  1. o telefone do cônjuge informado
 *  2. o nome completo do cônjuge informado
 *  3. alguém que já tinha me informado como cônjuge (pelo meu telefone
 *     ou pelo meu nome — inclusive só o primeiro nome, se for do mesmo GCA)
 * Só vincula quando a resposta é única, para não casar as pessoas erradas.
 */
async function linkSpouse(
  supabase: ReturnType<typeof createAdminClient>,
  o: { churchId: string; gcaId: string; personId: string; myName: string; myPhone: string; spouseName: string | null; spousePhone: string | null },
): Promise<string | null> {
  const { data: people, error } = await supabase
    .from('people')
    .select('id, full_name, phone, spouse_id, spouse_name, spouse_phone')
    .eq('church_id', o.churchId)
    .neq('id', o.personId)
    .limit(10000)
  if (error || !people) return null

  const free = (p: { spouse_id: string | null }) => !p.spouse_id || p.spouse_id === o.personId
  const one = <T,>(list: T[]) => (list.length === 1 ? list[0] : undefined)

  let spouse =
    (o.spousePhone && one(people.filter(p => free(p) && p.phone && phoneKey(p.phone) === phoneKey(o.spousePhone!)))) ||
    (o.spouseName && one(people.filter(p => free(p) && normName(p.full_name) === normName(o.spouseName!)))) ||
    one(people.filter(p => free(p) && (
      (p.spouse_phone && phoneKey(p.spouse_phone) === phoneKey(o.myPhone)) ||
      (p.spouse_name && normName(p.spouse_name) === normName(o.myName))
    )))

  // Último recurso: casal do MESMO GCA que só escreveu o primeiro nome
  if (!spouse && o.spouseName) {
    const { data: rows } = await supabase
      .from('discipleship_members').select('person_id').eq('discipleship_id', o.gcaId).neq('status', 'inativo')
    const inGca = new Set((rows || []).map(r => r.person_id))
    spouse = one(people.filter(p =>
      free(p) && inGca.has(p.id) &&
      firstName(p.full_name) === firstName(o.spouseName) &&
      (!p.spouse_name || firstName(p.spouse_name) === firstName(o.myName))
    ))
  }
  if (!spouse) return null

  await supabase.from('people').update({ spouse_id: spouse.id }).eq('id', o.personId)
  await supabase.from('people').update({
    spouse_id: o.personId,
    marital_status: 'casado',
    ...(spouse.spouse_name ? {} : { spouse_name: o.myName }),
  }).eq('id', spouse.id)
  return spouse.full_name
}
