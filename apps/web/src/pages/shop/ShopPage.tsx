import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Modal, Button, Skeleton } from '../../components/ui';
import { t } from '../../i18n';
import { ApiError } from '../../services/api-client';
import { getShopItems, getWallet, purchaseItem, type ShopItem } from '../../services/economy';
import { useSessionStore, selectIsAuthenticated } from '../../stores/session';

function purchaseError(error: unknown): string {
  if (!(error instanceof ApiError)) return t('shop.error.default');
  switch (error.code) {
    case 'INSUFFICIENT_BITS':
      return t('shop.error.INSUFFICIENT_BITS');
    case 'HINT_LOCKED':
      return t('shop.error.HINT_LOCKED');
    case 'HINT_SOLO_ONLY':
      return t('shop.error.HINT_SOLO_ONLY');
    case 'HINT_DURING_EVENT':
      return t('shop.error.HINT_DURING_EVENT');
    case 'HINT_DURING_BOSS':
      return t('shop.error.HINT_DURING_BOSS');
    case 'HINT_NOT_ALLOWED':
      return t('shop.error.HINT_NOT_ALLOWED');
    default:
      return t('shop.error.default');
  }
}

function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function itemIcon(kind?: string): string {
  const map: Record<string, string> = { avatar: '◉', cosmetic: '✦', hint: '◈', potion: '⚗', boost: '⚡', badge: '⬡' };
  return map[kind ?? ''] ?? '▣';
}

function kindLabel(kind?: string): string {
  const map: Record<string, string> = {
    avatar: 'Avatar',
    cosmetic: 'Cosmétique',
    hint: 'Indice',
    potion: 'Potion',
    boost: 'Boost',
    badge: 'Badge'
  };
  return map[kind ?? ''] ?? 'Objet';
}

export function ShopPage(): JSX.Element {
  const authenticated = useSessionStore(selectIsAuthenticated);
  const verified = useSessionStore((state) => state.user?.emailVerified === true);
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<ShopItem | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const walletQuery = useQuery({
    queryKey: ['wallet'],
    queryFn: ({ signal }) => getWallet(signal),
    enabled: authenticated
  });
  const shopQuery = useQuery({
    queryKey: ['shop'],
    queryFn: ({ signal }) => getShopItems(signal),
    enabled: authenticated
  });

  const purchase = useMutation({
    mutationFn: (item: ShopItem) => purchaseItem(item.id ?? '', newIdempotencyKey()),
    onSuccess: async () => {
      setSelected(null);
      setError(null);
      setSuccess(t('shop.success'));
      await queryClient.invalidateQueries({ queryKey: ['wallet'] });
      await queryClient.invalidateQueries({ queryKey: ['shop'] });
    },
    onError: (cause: unknown) => {
      setError(purchaseError(cause));
    }
  });

  if (!authenticated) {
    return (
      <section className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-10 md:px-6">
        <div className="cq-card p-8">
          <p className="cq-kicker">SHOP</p>
          <h1 className="mt-3 text-3xl font-bold">{t('shop.title')}</h1>
          <p role="alert" className="mt-3 text-muted">{t('common.loginRequired')}</p>
          <Link to="/login" className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-primary px-5 font-semibold text-surface no-underline">
            {t('common.login')}
          </Link>
        </div>
      </section>
    );
  }

  const balance = walletQuery.data?.balance ?? 0;

  return (
    <section className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 md:px-6 md:py-14">
      <header className="cq-hero">
        <div className="relative z-10 flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="cq-kicker"><span aria-hidden="true">⬡</span> BITS MARKET</p>
            <h1 className="mt-4 text-4xl font-extrabold tracking-tight text-ink">{t('shop.title')}</h1>
            <p className="mt-2 max-w-2xl text-muted">{t('shop.subtitle')}</p>
          </div>
          <div className="cq-muted-panel min-w-[180px] px-5 py-4">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted">Balance</p>
            <p className="mt-1 text-3xl font-black text-warning" aria-label={t('shop.balance', { value: balance })}>
              {balance} <span className="text-base font-semibold text-muted">Bits</span>
            </p>
          </div>
        </div>
      </header>

      {!verified && <p className="rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm text-warning">{t('shop.verifyEmail')}</p>}
      {success && (
        <p role="status" className="rounded-xl border border-success/30 bg-success/10 p-4 text-sm text-success">
          ✓ {success}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
          {error}
        </p>
      )}

      {shopQuery.isError ? (
        <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm text-danger">
          {t('shop.error.load')}
        </p>
      ) : shopQuery.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : shopQuery.data?.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shopQuery.data.map((item) => {
            const affordable = balance >= (item.priceBits ?? 0);
            const disabled = !item.available || !verified || !affordable;
            return (
              <li key={item.id} className="cq-card cq-card-hover flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-2xl text-primary">
                    <span aria-hidden="true">{itemIcon(item.kind)}</span>
                  </span>
                  <span className="rounded-full border border-elevated bg-elevated/50 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted">
                    {kindLabel(item.kind)}
                  </span>
                </div>
                <h2 className="mt-4 text-lg font-semibold text-ink">{item.name}</h2>
                <p className="mt-1 text-sm text-muted">{(item as { description?: string }).description ?? t('shop.subtitle')}</p>
                <div className="mt-5 flex items-end justify-between gap-3">
                  <p className="text-xl font-black text-warning">
                    {item.priceBits ?? 0} <span className="text-xs font-semibold text-muted">Bits</span>
                  </p>
                  {!affordable && item.available ? (
                    <span className="text-xs text-muted">{t('shop.error.INSUFFICIENT_BITS')}</span>
                  ) : null}
                </div>
                <Button
                  type="button"
                  className="mt-4"
                  disabled={disabled}
                  onClick={() => {
                    setError(null);
                    setSuccess(null);
                    setSelected(item);
                  }}
                >
                  {t('shop.buy')}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="cq-card p-10 text-center">
          <p className="text-4xl" aria-hidden="true">⬡</p>
          <p className="mt-3 text-muted">{t('shop.empty')}</p>
        </div>
      )}

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={t('shop.confirmTitle')}
        description={
          selected
            ? t('shop.confirmBody', { name: selected.name ?? '', price: selected.priceBits ?? 0 })
            : undefined
        }
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setSelected(null)}>
              {t('common.close')}
            </Button>
            <Button
              type="button"
              disabled={purchase.isPending}
              onClick={() => selected && purchase.mutate(selected)}
            >
              {t('shop.confirm')}
            </Button>
          </>
        }
      >
        {selected ? (
          <div className="flex items-center gap-4 rounded-xl border border-elevated bg-elevated/30 p-4">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-2xl text-primary">{itemIcon(selected.kind)}</span>
            <div>
              <p className="font-semibold text-ink">{selected.name}</p>
              <p className="text-sm text-warning">{selected.priceBits ?? 0} Bits</p>
            </div>
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
