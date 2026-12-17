import { useEffect, useMemo, useRef, useState } from 'react'
import { Banner } from './Banner'
import { Dialog } from './Dialog'
import { getStorePromotionsCatalog, sendStorePromotionEmail } from '../lib/api'
import { formatCount, formatDate } from '../lib/format'
import { useToast } from '../toast'

function isOfferLive(offer) {
  return offer.active && new Date(offer.endsAt).getTime() > Date.now()
}

function offerStatus(offer) {
  if (!offer.active) return { label: 'Inactive', tone: 'mute' }
  if (new Date(offer.endsAt).getTime() <= Date.now()) return { label: 'Ended', tone: 'mute' }
  return { label: 'Active', tone: 'good' }
}

function toggleId(list, id) {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id]
}

function PromotionMailForm({ store, onClose, onBusyChange }) {
  const toast = useToast()
  const selectAllRef = useRef(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [catalog, setCatalog] = useState(null)
  const [selectedOfferIds, setSelectedOfferIds] = useState([])
  const [selectedPerkIds, setSelectedPerkIds] = useState([])
  const [testEmail, setTestEmail] = useState('')
  const [testSuccess, setTestSuccess] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [actionError, setActionError] = useState('')
  const [sendingMode, setSendingMode] = useState(null)

  useEffect(() => {
    let cancelled = false
    getStorePromotionsCatalog(store.id)
      .then((data) => {
        if (cancelled) return
        setCatalog(data)
        setSelectedOfferIds(data.offers.filter(isOfferLive).map((o) => o.id))
        setSelectedPerkIds(data.perks.filter((p) => p.active).map((p) => p.id))
      })
      .catch((error) => {
        if (cancelled) return
        setLoadError(error.message || 'Could not load store perks and offers.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [store.id])

  useEffect(() => {
    onBusyChange(sendingMode !== null)
  }, [sendingMode, onBusyChange])

  const allOfferIds = useMemo(() => (catalog?.offers ?? []).map((o) => o.id), [catalog])
  const allPerkIds = useMemo(() => (catalog?.perks ?? []).map((p) => p.id), [catalog])
  const totalItems = allOfferIds.length + allPerkIds.length
  const selectedCount = selectedOfferIds.length + selectedPerkIds.length
  const allSelected = totalItems > 0 && selectedCount === totalItems
  const partiallySelected = selectedCount > 0 && selectedCount < totalItems

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = partiallySelected
    }
  }, [partiallySelected])

  function handleSelectAll(checked) {
    setActionError('')
    setTestSuccess('')
    setConfirmed(false)
    if (checked) {
      setSelectedOfferIds(allOfferIds)
      setSelectedPerkIds(allPerkIds)
    } else {
      setSelectedOfferIds([])
      setSelectedPerkIds([])
    }
  }

  function onToggleOffer(id) {
    setActionError('')
    setTestSuccess('')
    setConfirmed(false)
    setSelectedOfferIds((prev) => toggleId(prev, id))
  }

  function onTogglePerk(id) {
    setActionError('')
    setTestSuccess('')
    setConfirmed(false)
    setSelectedPerkIds((prev) => toggleId(prev, id))
  }

  async function onSendTest(event) {
    event.preventDefault()
    setActionError('')
    setTestSuccess('')

    if (selectedCount === 0) {
      setActionError('Select at least one perk or offer before sending.')
      return
    }
    const email = testEmail.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setActionError('Enter a valid email address for the test mail.')
      return
    }

    setSendingMode('test')
    try {
      const res = await sendStorePromotionEmail(store.id, {
        perkIds: selectedPerkIds,
        promotionIds: selectedOfferIds,
        testEmail: email,
      })
      setTestSuccess(`Test mail sent to ${res.testEmail}. Check the inbox, then confirm below to send batch mail.`)
    } catch (error) {
      setActionError(error.message || 'Could not send test mail.')
    } finally {
      setSendingMode(null)
    }
  }

  async function onSendBatch() {
    if (!catalog) return
    setActionError('')

    if (selectedCount === 0) {
      setActionError('Select at least one perk or offer before sending.')
      return
    }
    if (!confirmed) {
      setActionError('Confirm before sending batch mail to all Hunt users.')
      return
    }

    setSendingMode('batch')
    try {
      const res = await sendStorePromotionEmail(store.id, {
        perkIds: selectedPerkIds,
        promotionIds: selectedOfferIds,
      })
      toast(`Sent promotion mail for ${res.storeName} to ${formatCount(res.sent)} Hunt users`)
      onClose()
    } catch (error) {
      setActionError(error.message || 'Could not send batch promotion mail.')
    } finally {
      setSendingMode(null)
    }
  }

  const busy = sendingMode !== null
  const recipientCount = catalog?.recipientCount ?? 0

  return (
    <>
      <p className="dialog__who">
        {store.name}
        {store.address ? <span className="promo-dialog__addr"> — {store.address}</span> : null}
      </p>

      {loading ? <p className="status-line">Loading perks and offers…</p> : null}
      {loadError ? <Banner tone="error">{loadError}</Banner> : null}

      {catalog && !loading ? (
        <>
          {catalog.store.bannedAt ? (
            <Banner tone="error">
              This store is currently banned. Restore it before sending batch mail to Hunt users.
            </Banner>
          ) : null}

          {totalItems === 0 ? (
            <p className="empty promo-dialog__empty">
              This store does not have any perks or offers yet.
            </p>
          ) : (
            <>
              <div className="promo-dialog__head">
                <label className="check-row check-row--all">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={allSelected}
                    disabled={busy}
                    onChange={(event) => handleSelectAll(event.target.checked)}
                  />
                  <span>Select all ({selectedCount}/{totalItems})</span>
                </label>
                <span className="promo-dialog__rates">
                  {catalog.store.pointsPerPhoto} pts/photo · {catalog.store.pointsPerVideo} pts/video
                </span>
              </div>

              {catalog.offers.length > 0 ? (
                <div className="promo-group">
                  <p className="promo-group__title">Offers ({catalog.offers.length})</p>
                  <div className="promo-list">
                    {catalog.offers.map((offer) => {
                      const status = offerStatus(offer)
                      return (
                        <label key={offer.id} className="check-row">
                          <input
                            type="checkbox"
                            checked={selectedOfferIds.includes(offer.id)}
                            disabled={busy}
                            onChange={() => onToggleOffer(offer.id)}
                          />
                          <span className="check-row__body">
                            <span className="check-row__title">{offer.title}</span>
                            <span className="check-row__meta">
                              {formatDate(offer.startsAt)} – {formatDate(offer.endsAt)}
                            </span>
                          </span>
                          <span className={`pill pill--${status.tone}`}>{status.label}</span>
                        </label>
                      )
                    })}
                  </div>
                </div>
              ) : null}

              {catalog.perks.length > 0 ? (
                <div className="promo-group">
                  <p className="promo-group__title">Perks ({catalog.perks.length})</p>
                  <div className="promo-list">
                    {catalog.perks.map((perk) => (
                      <label key={perk.id} className="check-row">
                        <input
                          type="checkbox"
                          checked={selectedPerkIds.includes(perk.id)}
                          disabled={busy}
                          onChange={() => onTogglePerk(perk.id)}
                        />
                        <span className="check-row__body">
                          <span className="check-row__title">{perk.title}</span>
                          <span className="check-row__meta">{formatCount(perk.pointsRequired)} pts</span>
                        </span>
                        <span className={`pill pill--${perk.active ? 'good' : 'mute'}`}>
                          {perk.active ? 'Active' : 'Inactive'}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}

              {actionError ? <Banner tone="error">{actionError}</Banner> : null}
              {testSuccess ? <Banner tone="good">{testSuccess}</Banner> : null}

              <form className="promo-test" onSubmit={onSendTest}>
                <label className="promo-test__label" htmlFor="promo-test-email">
                  Send test mail
                </label>
                <div className="promo-test__row">
                  <input
                    id="promo-test-email"
                    type="email"
                    className="control"
                    value={testEmail}
                    disabled={busy}
                    onChange={(event) => {
                      setTestEmail(event.target.value)
                      setActionError('')
                    }}
                    placeholder="you@example.com"
                  />
                  <button
                    type="submit"
                    className="btn btn--quiet"
                    disabled={busy || selectedCount === 0}
                  >
                    {sendingMode === 'test' ? 'Sending…' : 'Send test mail'}
                  </button>
                </div>
              </form>

              <div className="promo-confirm">
                <label className="check-row check-row--confirm">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    disabled={busy || catalog.store.bannedAt || selectedCount === 0}
                    onChange={(event) => {
                      setConfirmed(event.target.checked)
                      setActionError('')
                    }}
                  />
                  <span>
                    Confirm sending batch mail to all <strong>{formatCount(recipientCount)}</strong> active Hunt users
                  </span>
                </label>
              </div>
            </>
          )}
        </>
      ) : null}

      <div className="dialog__actions">
        <button type="button" className="btn btn--quiet" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        {catalog && totalItems > 0 ? (
          <button
            type="button"
            className="btn btn--primary"
            onClick={onSendBatch}
            disabled={
              busy ||
              loading ||
              Boolean(catalog.store.bannedAt) ||
              selectedCount === 0 ||
              recipientCount === 0 ||
              !confirmed
            }
          >
            {sendingMode === 'batch'
              ? 'Sending batch…'
              : `Send to ${formatCount(recipientCount)} users`}
          </button>
        ) : null}
      </div>
    </>
  )
}

export function PromotionMailDialog({ store, onClose }) {
  const [busy, setBusy] = useState(false)

  return (
    <Dialog
      open={Boolean(store)}
      title="Send email promotion"
      className="dialog--wide"
      onClose={() => {
        if (!busy) onClose()
      }}
    >
      {store ? <PromotionMailForm key={store.id} store={store} onClose={onClose} onBusyChange={setBusy} /> : null}
    </Dialog>
  )
}
