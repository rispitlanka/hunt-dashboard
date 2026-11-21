import { useEffect, useRef, useState } from 'react'
import { Banner } from '../components/Banner'
import { Field } from '../components/Field'
import { Page } from '../components/Page'
import { describedBy } from '../lib/form'
import { listStores, perkHunterDesk, setPerkHunterPrize } from '../lib/api'
import { formatCount } from '../lib/format'
import { useQuery } from '../lib/query'
import { useToast } from '../toast'

const emptyForm = { title: '', shopId: '', area: '' }
const noShops = []

async function loadShops() {
  const shops = []
  let offset = 0
  let total = Infinity
  while (offset < total && offset < 500) {
    const page = await listStores({ limit: 100, offset, sort: 'newest' })
    shops.push(...(page.items ?? []).filter((shop) => !shop.bannedAt))
    total = page.total ?? shops.length
    offset += page.items?.length ?? 0
    if (!page.items?.length) break
  }
  shops.sort((a, b) => a.name.localeCompare(b.name))
  return shops
}

function shopArea(shop) {
  return (shop.address ?? '').trim().slice(0, 80)
}

function validate(form, shops) {
  const errors = {}
  const title = form.title.trim()
  if (title.length < 2) errors.title = 'Offer needs at least 2 characters.'
  else if (title.length > 80) errors.title = 'Offer must be 80 characters or fewer.'
  const shop = shops.find((item) => item.id === form.shopId)
  if (!shop) errors.shopId = 'Choose a shop.'
  else if (shop.name.trim().length > 80) errors.shopId = 'That shop name is too long to use as the partner.'
  const area = form.area.trim()
  if (area.length < 2) errors.area = 'Area needs at least 2 characters.'
  else if (area.length > 80) errors.area = 'Area must be 80 characters or fewer.'
  return errors
}

function monthNote(desk) {
  if (desk.month.status === 'upcoming') return 'This board has not opened. Guests will see the prize when the month starts.'
  if (desk.month.status === 'closed') {
    const leader = desk.hunters[0]
    return leader
      ? `${leader.username} finished first with ${formatCount(leader.perks)} ${leader.perks === 1 ? 'perk' : 'perks'}. Saving fills their voucher.`
      : 'Nobody redeemed a perk this month, so there is no winner.'
  }
  const days = desk.month.daysLeft
  return `${days} ${days === 1 ? 'day' : 'days'} left. Rank 1 at midnight on the 1st wins this.`
}

export function PerkHunters() {
  const toast = useToast()
  const [month, setMonth] = useState('')
  const state = useQuery(month ? `perk-hunters:${month}` : 'perk-hunters:current', () => perkHunterDesk(month || undefined))
  const shopsQuery = useQuery('shops:prize', loadShops)
  const shops = shopsQuery.data ?? noShops
  const [form, setForm] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const loadedKey = useRef('')

  useEffect(() => {
    if (state.status !== 'ready' || !state.data || shopsQuery.status !== 'ready') return
    if (loadedKey.current === state.data.month.key) return
    loadedKey.current = state.data.month.key
    const match = shops.find((shop) => shop.name === state.data.prize?.partner)
    setForm({
      title: state.data.prize?.title ?? '',
      shopId: match?.id ?? '',
      area: state.data.prize?.area ?? (match ? shopArea(match) : ''),
    })
    setErrors({})
    setFormError('')
  }, [state.status, state.data, shopsQuery.status, shopsQuery.data, shops])

  function set(key, value) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function chooseShop(shopId) {
    const shop = shops.find((item) => item.id === shopId)
    setForm((current) => ({
      ...current,
      shopId,
      area: shop ? shopArea(shop) : current.area,
    }))
  }

  async function onSubmit(event) {
    event.preventDefault()
    if (state.status !== 'ready' || !state.data) return
    const next = validate(form, shops)
    setErrors(next)
    setFormError('')
    if (Object.keys(next).length) return
    const shop = shops.find((item) => item.id === form.shopId)
    setBusy(true)
    try {
      await setPerkHunterPrize({
        monthKey: state.data.month.key,
        title: form.title.trim(),
        partner: shop.name.trim(),
        area: form.area.trim(),
      })
      toast(`Prize saved for ${state.data.month.name}`)
      state.refresh()
    } catch (error) {
      setFormError(error.message || 'The prize was not saved.')
    } finally {
      setBusy(false)
    }
  }

  const desk = state.status === 'ready' ? state.data : null
  const selected = month || desk?.month.key

  return (
    <Page
      title="Perk Hunters"
      lede="Set the partner offer for a month. One perk redeemed is one point, the board resets on the 1st, and a tie goes to whoever got there first."
    >
      {state.status === 'loading' ? <p className="status-line">Loading the board.</p> : null}
      {state.status === 'error' ? <Banner tone="error">{state.error.message}</Banner> : null}
      {desk ? (
        <>
          <div className="filters" role="group" aria-label="Month">
            {(desk.months.some((item) => item.key === desk.month.key)
              ? desk.months
              : [...desk.months, { key: desk.month.key, name: desk.month.name, year: desk.month.year }]
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                aria-pressed={selected === item.key}
                onClick={() => setMonth(item.key)}
              >
                {item.name} {item.year}
              </button>
            ))}
          </div>
          <p className="lede" style={{ marginBottom: 22 }}>
            {monthNote(desk)}
          </p>
          <form className="form" onSubmit={onSubmit} noValidate>
            {formError ? <Banner tone="error">{formError}</Banner> : null}
            <fieldset>
              <legend>
                {desk.prize ? `${desk.month.name} ${desk.month.year}` : `Name the ${desk.month.name} prize`}
              </legend>
              <Field id="prize-title" label="Offer" error={errors.title} hint="What the winner shows at the counter.">
                <input
                  id="prize-title"
                  className="control"
                  value={form.title}
                  maxLength={80}
                  aria-invalid={Boolean(errors.title)}
                  aria-describedby={describedBy('prize-title', { error: errors.title, hint: true })}
                  onChange={(event) => set('title', event.target.value)}
                />
              </Field>
              <div className="fields-2">
                <Field
                  id="prize-partner"
                  label="Partner"
                  error={errors.shopId || (shopsQuery.status === 'error' ? shopsQuery.error.message : '')}
                  hint={
                    shopsQuery.status === 'loading'
                      ? 'Loading shops.'
                      : shops.length
                        ? 'The shop that gives this prize.'
                        : 'Onboard a shop before naming a prize.'
                  }
                >
                  <select
                    id="prize-partner"
                    className="control"
                    value={form.shopId}
                    disabled={shopsQuery.status !== 'ready' || !shops.length}
                    aria-invalid={Boolean(errors.shopId)}
                    aria-describedby={describedBy('prize-partner', {
                      error: errors.shopId || shopsQuery.error?.message,
                      hint: true,
                    })}
                    onChange={(event) => chooseShop(event.target.value)}
                  >
                    <option value="">{shopsQuery.status === 'loading' ? 'Loading shops' : 'Choose a shop'}</option>
                    {shops.map((shop) => (
                      <option key={shop.id} value={shop.id}>
                        {shop.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id="prize-area" label="Area" error={errors.area} hint="Filled from the shop. Shorten it if you want.">
                  <input
                    id="prize-area"
                    className="control"
                    value={form.area}
                    maxLength={80}
                    aria-invalid={Boolean(errors.area)}
                    aria-describedby={describedBy('prize-area', { error: errors.area, hint: true })}
                    onChange={(event) => set('area', event.target.value)}
                  />
                </Field>
              </div>
              <button className="btn btn--primary" type="submit" disabled={busy}>
                {busy ? 'Saving…' : desk.prize ? 'Update prize' : 'Save prize'}
              </button>
            </fieldset>
          </form>

          <div className="section-head">
            <h2>{desk.month.status === 'closed' ? 'Final board' : 'Board'}</h2>
          </div>
          {desk.hunters.length ? (
            <div className="table-wrap">
              <table className="register">
                <caption className="sr">Perk Hunters for {desk.month.name} {desk.month.year}</caption>
                <thead>
                  <tr>
                    <th scope="col">Rank</th>
                    <th scope="col">Guest</th>
                    <th scope="col">Perks</th>
                  </tr>
                </thead>
                <tbody>
                  {desk.hunters.map((hunter) => (
                    <tr key={`${hunter.rank}-${hunter.username}`}>
                      <td className="register__count">{String(hunter.rank).padStart(2, '0')}</td>
                      <td>{hunter.username}</td>
                      <td className="register__count">{formatCount(hunter.perks)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="empty">No perks redeemed in {desk.month.name} yet.</p>
          )}

          {desk.saved.length ? (
            <>
              <div className="section-head">
                <h2>Prizes already set</h2>
              </div>
              <div className="table-wrap">
                <table className="register">
                  <caption className="sr">Prizes already set</caption>
                  <thead>
                    <tr>
                      <th scope="col">Month</th>
                      <th scope="col">Offer</th>
                      <th scope="col">
                        <span className="sr">Open</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {desk.saved.map((prize) => (
                      <tr key={prize.monthKey}>
                        <td className="register__count">{prize.monthKey}</td>
                        <td>
                          <span className="register__name">{prize.title}</span>
                          <span className="register__meta">
                            {prize.partner}, {prize.area}
                          </span>
                        </td>
                        <td>
                          <button type="button" className="linkish linkish--good" onClick={() => setMonth(prize.monthKey)}>
                            Edit
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </Page>
  )
}
