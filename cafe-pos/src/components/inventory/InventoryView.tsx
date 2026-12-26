import { useMemo, useState } from 'react';
import { MoreHorizontal, Search, X } from 'lucide-react';
import { MenuItem, StockChange, StockLogEntry, StockReason } from '../../types';
import { stockStatus } from '../../lib/stock';
import { stationMeta } from '../../lib/stations';
import { dateKey, formatClock } from '../../lib/time';
import { DishImage } from '../DishImage';
import { Modal } from '../Modal';
import { StockDialog, StockDialogMode } from './StockDialog';

interface InventoryViewProps {
  menuItems: MenuItem[];
  stockLog: StockLogEntry[];
  onApplyStockChanges: (changes: StockChange[]) => void;
  onSaveMenuItem: (item: MenuItem) => void;
  onShowToast: (msg: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

const REASON_LABELS: Record<StockReason, string> = {
  sale: 'Sale',
  restock: 'Restock',
  count: 'Count',
  waste: 'Waste',
  opening: 'Opening count',
  auto_86: 'Auto-86',
  back_in_stock: 'Back in stock',
};

export function InventoryView({
  menuItems,
  stockLog,
  onApplyStockChanges,
  onSaveMenuItem,
  onShowToast,
}: InventoryViewProps) {
  const [filter, setFilter] = useState<'all' | 'low' | 'out' | 'below_par' | 'untracked'>('all');
  const [search, setSearch] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [dialogState, setDialogState] = useState<{
    open: boolean;
    mode: StockDialogMode;
    item: MenuItem | null;
  }>({ open: false, mode: 'restock', item: null });
  const [fillParOpen, setFillParOpen] = useState(false);
  const [logLimit, setLogLimit] = useState(50);

  const todayKey = dateKey(new Date());

  const trackedItems = useMemo(
    () => menuItems.filter((m) => m.trackStock && !m.archived),
    [menuItems]
  );

  const summary = useMemo(() => {
    let low = 0;
    let out = 0;
    let belowPar = 0;
    for (const it of trackedItems) {
      const st = stockStatus(it);
      if (st === 'low') low++;
      if (st === 'out') out++;
      if (it.stockOnHand < it.parLevel) belowPar++;
    }
    const unitsSoldToday = stockLog
      .filter((l) => l.reason === 'sale' && dateKey(new Date(l.timestamp)) === todayKey)
      .reduce((s, l) => s + Math.abs(l.change), 0);
    return {
      tracked: trackedItems.length,
      low,
      out,
      unitsSoldToday,
      belowPar,
    };
  }, [trackedItems, stockLog, todayKey]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = menuItems.filter((m) => {
      if (m.archived) return false;
      if (q && !m.name.toLowerCase().includes(q) && !m.code.toLowerCase().includes(q)) {
        return false;
      }
      if (filter === 'untracked') return !m.trackStock;
      if (!m.trackStock) return false;
      const st = stockStatus(m);
      if (filter === 'low') return st === 'low';
      if (filter === 'out') return st === 'out';
      if (filter === 'below_par') return m.stockOnHand < m.parLevel;
      return true;
    });

    const rank = (m: MenuItem) => {
      const st = stockStatus(m);
      if (st === 'out') return 0;
      if (st === 'low') return 1;
      if (m.stockOnHand < m.parLevel) return 2;
      return 3;
    };

    return list.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  }, [menuItems, filter, search]);

  const itemsToFill = useMemo(
    () =>
      trackedItems
        .filter((it) => it.stockOnHand < it.parLevel)
        .map((it) => ({ item: it, add: it.parLevel - it.stockOnHand })),
    [trackedItems]
  );

  const handleFillToPar = () => {
    const changes: StockChange[] = itemsToFill.map(({ item, add }) => ({
      menuItemId: item.id,
      change: add,
      reason: 'restock',
      note: 'Filled to par',
    }));
    onApplyStockChanges(changes);
    setFillParOpen(false);
    onShowToast(`Filled ${changes.length} items to par.`, 'success');
  };

  const formatLogTime = (iso: string) => {
    const d = new Date(iso);
    if (dateKey(d) === todayKey) return formatClock(d);
    return `${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${formatClock(d)}`;
  };

  return (
    <div className="flex-1 flex flex-col p-4 lg:p-6 max-w-[1440px] w-full mx-auto overflow-y-auto">
      {/* Header */}
      <div className="pb-4 border-b border-[#DEDFD8] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1
            id="view-title"
            tabIndex={-1}
            className="font-serif font-semibold text-[24px] leading-tight text-[#282824] focus:outline-none"
          >
            Inventory
          </h1>
          <p className="mt-1 text-[13px] text-[#63635D]">
            Portions on hand for tracked items. Sending an order deducts stock; an item 86s itself at zero.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setDialogState({ open: true, mode: 'bulk_count', item: null })}
            className="h-11 px-4 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3]"
          >
            Count stock
          </button>
          <button
            type="button"
            disabled={itemsToFill.length === 0}
            onClick={() => setFillParOpen(true)}
            className="h-11 px-4 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3] disabled:opacity-45"
          >
            Fill all to par
          </button>
        </div>
      </div>

      {/* Summary strip */}
      <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="bg-white border border-[#DEDFD8] rounded-[10px] p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#63635D]">Tracked items</div>
          <div className="mt-1 font-bold text-[22px] text-[#282824] tabular-nums">{summary.tracked}</div>
        </div>
        <div className="bg-white border border-[#DEDFD8] rounded-[10px] p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#63635D]">Low</div>
          <div className="mt-1 font-bold text-[22px] text-[#825400] tabular-nums">{summary.low}</div>
        </div>
        <div className="bg-white border border-[#DEDFD8] rounded-[10px] p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#63635D]">86'd</div>
          <div className="mt-1 font-bold text-[22px] text-[#AD3030] tabular-nums">{summary.out}</div>
        </div>
        <div className="bg-white border border-[#DEDFD8] rounded-[10px] p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#63635D]">Units sold today</div>
          <div className="mt-1 font-bold text-[22px] text-[#282824] tabular-nums">{summary.unitsSoldToday}</div>
        </div>
        <div className="col-span-2 sm:col-span-1 bg-white border border-[#DEDFD8] rounded-[10px] p-3.5">
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#63635D]">Below par</div>
          <div className="mt-1 font-bold text-[22px] text-[#282824] tabular-nums">{summary.belowPar}</div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="mt-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {(
            [
              { id: 'all', label: 'All tracked' },
              { id: 'low', label: 'Low' },
              { id: 'out', label: "86'd" },
              { id: 'below_par', label: 'Below par' },
              { id: 'untracked', label: 'Not tracked' },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              aria-pressed={filter === chip.id}
              onClick={() => setFilter(chip.id)}
              className={`h-11 px-3.5 rounded-lg border text-[13px] font-semibold shrink-0 ${
                filter === chip.id
                  ? 'bg-[#282824] border-[#282824] text-white'
                  : 'bg-white border-[#DEDFD8] text-[#282824] hover:bg-[#F7F6F3]'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 text-[#63635D] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            aria-label="Search inventory items"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search items..."
            className="w-full h-11 pl-9 pr-3 rounded-[6px] border border-[#DEDFD8] bg-white text-[14px]"
          />
        </div>
      </div>

      {/* Items table */}
      <div className="mt-3 bg-white border border-[#DEDFD8] rounded-[10px] overflow-x-auto shrink-0">
        {filteredItems.length === 0 ? (
          <p className="p-8 text-center text-[14px] text-[#63635D]">
            No items match this filter.
          </p>
        ) : (
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead className="bg-[#F7F6F3] border-b border-[#DEDFD8] text-[12px] font-semibold text-[#63635D]">
              <tr>
                <th className="sticky left-0 z-10 bg-[#F7F6F3] py-3 px-4">Item</th>
                <th className="py-3 px-3">Station</th>
                <th className="py-3 px-3 text-right">On hand</th>
                <th className="py-3 px-3 text-right">Par</th>
                <th className="py-3 px-3">Level</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DEDFD8] text-[14px]">
              {filteredItems.map((it) => {
                const st = stockStatus(it);
                const sMeta = stationMeta(it.station);
                const SIcon = sMeta.icon;
                const ratio = it.parLevel > 0 ? Math.min(1, it.stockOnHand / it.parLevel) : 0;
                const barColor =
                  st === 'out'
                    ? 'bg-[#AD3030]'
                    : st === 'low'
                    ? 'bg-[#825400]'
                    : 'bg-[#3D580B]';

                return (
                  <tr key={it.id} className="hover:bg-[#F7F6F3]/70">
                    <td className="sticky left-0 bg-white py-3 px-4">
                      <div className="flex items-center gap-3">
                        <DishImage
                          item={it}
                          variant="thumb"
                          sizes="60px"
                          rounded="rounded-[4px]"
                          className="w-[60px] h-[40px] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-serif font-semibold text-[15px] text-[#282824]">
                            {it.name}
                          </div>
                          <div className="text-[11px] text-[#63635D]">{it.code}</div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <span className="inline-flex items-center gap-1.5 text-[13px] text-[#282824]">
                        <SIcon className="w-3.5 h-3.5 text-[#63635D]" />
                        {sMeta.label}
                      </span>
                    </td>

                    <td
                      className={`py-3 px-3 text-right font-bold text-[20px] tabular-nums ${
                        st === 'out'
                          ? 'text-[#AD3030]'
                          : st === 'low'
                          ? 'text-[#825400]'
                          : 'text-[#282824]'
                      }`}
                    >
                      {it.trackStock ? it.stockOnHand : '—'}
                    </td>

                    <td className="py-3 px-3 text-right text-[15px] text-[#63635D] tabular-nums">
                      {it.trackStock ? it.parLevel : '—'}
                    </td>

                    <td className="py-3 px-3">
                      {it.trackStock ? (
                        <div className="w-[120px] h-2 rounded-[4px] bg-[#DEDFD8] overflow-hidden">
                          <div
                            className={`h-full rounded-[4px] ${barColor}`}
                            style={{ width: `${Math.round(ratio * 100)}%` }}
                          />
                          <span className="sr-only">
                            {it.stockOnHand} of {it.parLevel}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[12px] text-[#63635D]">Untracked</span>
                      )}
                    </td>

                    <td className="py-3 px-3">
                      {!it.trackStock ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#F7F6F3] text-[#63635D] text-[11px] font-semibold">
                          Not tracked
                        </span>
                      ) : st === 'out' ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#FDECEC] text-[#AD3030] text-[11px] font-semibold">
                          86'd{it.autoEightySixed ? ' · auto' : ''}
                        </span>
                      ) : !it.available ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#FDECEC] text-[#AD3030] text-[11px] font-semibold">
                          86'd manually
                        </span>
                      ) : st === 'low' ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#FFF2D1] text-[#825400] text-[11px] font-semibold">
                          Low
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-[#EAF5EE] text-[#256044] text-[11px] font-semibold">
                          In stock
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right">
                      {!it.trackStock ? (
                        <button
                          type="button"
                          onClick={() => {
                            onSaveMenuItem({
                              ...it,
                              trackStock: true,
                              stockOnHand: 12,
                              parLevel: 16,
                              lowStockAt: 4,
                              autoEightySixed: false,
                            });
                            onShowToast(`Started tracking ${it.name}.`, 'info');
                          }}
                          className="h-11 px-3.5 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3]"
                        >
                          Start tracking
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-1.5 relative">
                          <button
                            type="button"
                            onClick={() =>
                              setDialogState({ open: true, mode: 'restock', item: it })
                            }
                            className="h-11 px-3.5 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3]"
                          >
                            Restock
                          </button>
                          <button
                            type="button"
                            aria-label={`More actions for ${it.name}`}
                            aria-expanded={openMenuId === it.id}
                            onClick={() =>
                              setOpenMenuId(openMenuId === it.id ? null : it.id)
                            }
                            className="w-11 h-11 rounded-lg border border-[#DEDFD8] bg-white flex items-center justify-center text-[#282824] hover:bg-[#F7F6F3]"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>

                          {openMenuId === it.id && (
                            <div
                              role="menu"
                              className="absolute right-0 top-12 z-20 w-44 rounded-lg border border-[#DEDFD8] bg-white py-1 text-left"
                              style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setDialogState({ open: true, mode: 'count', item: it });
                                }}
                                className="w-full h-11 px-3 text-[13px] font-medium text-[#282824] hover:bg-[#F7F6F3] text-left"
                              >
                                Set count
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setDialogState({ open: true, mode: 'waste', item: it });
                                }}
                                className="w-full h-11 px-3 text-[13px] font-medium text-[#AD3030] hover:bg-[#FDECEC] text-left"
                              >
                                Log waste
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  onSaveMenuItem({
                                    ...it,
                                    trackStock: false,
                                    autoEightySixed: false,
                                  });
                                  onShowToast(`Stopped tracking ${it.name}.`, 'info');
                                }}
                                className="w-full h-11 px-3 text-[13px] font-medium text-[#63635D] hover:bg-[#F7F6F3] text-left"
                              >
                                Stop tracking
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Stock log (full width below table) */}
      <div className="mt-6 bg-white border border-[#DEDFD8] rounded-[10px] overflow-hidden">
        <div className="p-4 border-b border-[#DEDFD8] flex items-center justify-between">
          <h2 className="font-sans font-semibold text-[16px] text-[#282824]">Stock log</h2>
          <span className="text-[12px] text-[#63635D] tabular-nums">
            Showing {Math.min(logLimit, stockLog.length)} of {stockLog.length}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead className="bg-[#F7F6F3] border-b border-[#DEDFD8] text-[12px] font-semibold text-[#63635D]">
              <tr>
                <th className="py-2.5 px-4">Time</th>
                <th className="py-2.5 px-3">Item</th>
                <th className="py-2.5 px-3 text-right">Change</th>
                <th className="py-2.5 px-3">Reason</th>
                <th className="py-2.5 px-3 text-right">Balance</th>
                <th className="py-2.5 px-3">Note</th>
                <th className="py-2.5 px-4">Operator</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DEDFD8] text-[13px]">
              {stockLog.slice(0, logLimit).map((entry) => (
                <tr key={entry.id}>
                  <td className="py-2.5 px-4 text-[#63635D] tabular-nums whitespace-nowrap">
                    {formatLogTime(entry.timestamp)}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-[#282824]">{entry.itemName}</td>
                  <td
                    className={`py-2.5 px-3 text-right font-semibold tabular-nums ${
                      entry.change > 0
                        ? 'text-[#256044]'
                        : entry.change < 0
                        ? 'text-[#282824]'
                        : 'text-[#63635D]'
                    }`}
                  >
                    {entry.change > 0
                      ? `+${entry.change}`
                      : entry.change < 0
                      ? `−${Math.abs(entry.change)}`
                      : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-[#282824]">{REASON_LABELS[entry.reason]}</td>
                  <td className="py-2.5 px-3 text-right font-semibold tabular-nums text-[#282824]">
                    {entry.balanceAfter}
                  </td>
                  <td className="py-2.5 px-3 text-[#63635D]">{entry.note}</td>
                  <td className="py-2.5 px-4 text-[#63635D]">{entry.operatorName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {stockLog.length > logLimit && (
          <div className="p-3 border-t border-[#DEDFD8] text-center">
            <button
              type="button"
              onClick={() => setLogLimit((l) => l + 50)}
              className="h-11 px-4 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3]"
            >
              Show 50 more
            </button>
          </div>
        )}
      </div>

      {/* StockDialog */}
      <StockDialog
        open={dialogState.open}
        mode={dialogState.mode}
        item={dialogState.item}
        trackedItems={trackedItems}
        onApply={(changes, msg) => {
          onApplyStockChanges(changes);
          setDialogState((s) => ({ ...s, open: false }));
          onShowToast(msg, 'success');
        }}
        onClose={() => setDialogState((s) => ({ ...s, open: false }))}
      />

      {/* Fill all to par confirm Modal */}
      <Modal
        open={fillParOpen}
        onClose={() => setFillParOpen(false)}
        titleId="fill-par-title"
        maxWidthClass="max-w-[460px]"
      >
        <div className="p-4 border-b border-[#DEDFD8] flex items-center justify-between">
          <h2 id="fill-par-title" className="font-serif font-semibold text-[20px] text-[#282824]">
            Fill all to par
          </h2>
          <button
            type="button"
            onClick={() => setFillParOpen(false)}
            aria-label="Close fill to par"
            className="w-11 h-11 -mr-2 rounded-lg flex items-center justify-center text-[#63635D] hover:bg-[#F7F6F3]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto space-y-3">
          <p className="text-[13px] text-[#63635D]">
            This will restock {itemsToFill.length} items back to their par levels:
          </p>
          <ul className="divide-y divide-[#DEDFD8] border border-[#DEDFD8] rounded-lg">
            {itemsToFill.map(({ item, add }) => (
              <li key={item.id} className="px-3 py-2 flex items-center justify-between text-[13px]">
                <span className="font-medium text-[#282824]">{item.name}</span>
                <span className="font-semibold text-[#256044] tabular-nums">+{add} (to {item.parLevel})</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="p-4 border-t border-[#DEDFD8] flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setFillParOpen(false)}
            className="h-11 px-4 rounded-lg border border-[#DEDFD8] bg-white text-[14px] font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleFillToPar}
            className="h-11 px-5 rounded-lg bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609]"
          >
            Fill to par
          </button>
        </div>
      </Modal>
    </div>
  );
}
