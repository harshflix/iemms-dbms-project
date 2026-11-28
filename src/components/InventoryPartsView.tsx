import React, { useCallback, useEffect, useState } from 'react';
import type { AudioConfig } from '../types/iemms';
import { playAccessGrantedChime, playAccessDeniedBuzz } from '../utils/audioSynth';

interface PartRow {
  part_number: string;
  description: string;
  spec_detail: string;
  supplier: string;
  bin_location: string;
  stock_qty: number;
  reorder_level: number;
  unit_price: number;
  unit_label: string;
}

interface InventoryPartsViewProps {
  audioConfig: AudioConfig;
  onRefreshMeta: () => void;
  refreshTick: number;
}

export const InventoryPartsView: React.FC<InventoryPartsViewProps> = ({
  audioConfig,
  onRefreshMeta,
  refreshTick,
}) => {
  const [parts, setParts] = useState<PartRow[]>([]);
  const [search, setSearch] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add Part Form
  const [partNum, setPartNum] = useState('');
  const [desc, setDesc] = useState('');
  const [spec, setSpec] = useState('OEM Grade Class A');
  const [supplier, setSupplier] = useState('SKF Precision GmbH');
  const [binLoc, setBinLoc] = useState('Bin A4');
  const [stockQty, setStockQty] = useState(12);
  const [reorderLvl, setReorderLvl] = useState(4);
  const [unitPrice, setUnitPrice] = useState(95.0);

  const loadParts = useCallback(async () => {
    try {
      const res = await fetch('/api/parts');
      if (res.ok) {
        const d = await res.json();
        setParts(d.parts || []);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadParts();
  }, [loadParts, refreshTick]);

  const handleRestock = async (partNumber: string, qty: number) => {
    try {
      const res = await fetch(`/api/parts/${encodeURIComponent(partNumber)}/restock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qty }),
      });
      const d = await res.json();
      if (res.ok) {
        playAccessGrantedChime(audioConfig);
        setBanner({ type: 'ok', text: `Restocked ${partNumber} (+${qty}). New bin stock: ${d.newQty}.` });
        await loadParts();
        onRefreshMeta();
      }
    } catch {
      playAccessDeniedBuzz(audioConfig);
    }
  };

  const handleCreatePart = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/parts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          part_number: partNum,
          description: desc,
          spec_detail: spec,
          supplier,
          bin_location: binLoc,
          stock_qty: stockQty,
          reorder_level: reorderLvl,
          unit_price: unitPrice,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        playAccessDeniedBuzz(audioConfig);
        setBanner({ type: 'err', text: d.error || 'Failed to add spare part SKU.' });
      } else {
        playAccessGrantedChime(audioConfig);
        setAddOpen(false);
        setPartNum('');
        setDesc('');
        setBanner({ type: 'ok', text: 'New SKU committed to parts_inventory catalog.' });
        await loadParts();
        onRefreshMeta();
      }
    } catch (err) {
      playAccessDeniedBuzz(audioConfig);
      setBanner({ type: 'err', text: String(err) });
    }
  };

  const lowCount = parts.filter((p) => p.stock_qty <= p.reorder_level).length;
  const totalValuation = parts.reduce((acc, p) => acc + p.stock_qty * p.unit_price, 0);

  const visible = parts.filter((p) => {
    if (onlyLow && p.stock_qty > p.reorder_level) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        p.part_number.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.supplier.toLowerCase().includes(q) ||
        p.bin_location.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="p-6 flex flex-col gap-6 max-w-[1600px] mx-auto w-full">
      {banner && (
        <div
          className={`px-4 py-2.5 rounded-xl flex items-center justify-between font-label-md text-label-md ${
            banner.type === 'ok'
              ? 'bg-tertiary/15 border border-tertiary/40 text-tertiary'
              : 'bg-error-container/30 border border-error/40 text-error'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}

      {/* Header Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-surface-container-low p-4 rounded-xl flex items-center justify-between">
          <div>
            <span className="font-label-sm text-label-sm text-on-surface-variant uppercase block">Registered SKUs</span>
            <span className="font-headline-lg text-headline-lg text-on-surface font-bold tabular-nums">
              {parts.length}
            </span>
          </div>
          <span className="material-symbols-outlined text-secondary text-[28px]">inventory_2</span>
        </div>
        <div className="bg-surface-container-low p-4 rounded-xl flex items-center justify-between">
          <div>
            <span className="font-label-sm text-label-sm text-error uppercase block">Low Stock Alerts</span>
            <span className="font-headline-lg text-headline-lg text-error font-bold tabular-nums">{lowCount}</span>
          </div>
          <span className="material-symbols-outlined text-error text-[28px]">warning</span>
        </div>
        <div className="bg-surface-container-low p-4 rounded-xl flex items-center justify-between">
          <div>
            <span className="font-label-sm text-label-sm text-tertiary uppercase block">Warehouse Valuation</span>
            <span className="font-headline-lg text-headline-lg text-tertiary font-bold tabular-nums">
              ${totalValuation.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <span className="material-symbols-outlined text-tertiary text-[28px]">payments</span>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-surface-container-low p-4 rounded-xl flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="flex items-center gap-2 bg-surface-container px-3 py-2 rounded-lg min-w-[260px] flex-1 max-w-md">
            <span className="material-symbols-outlined text-[18px] text-on-surface-variant">search</span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search part number, supplier, bin location..."
              className="bg-transparent text-on-surface font-body-md w-full focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setOnlyLow((v) => !v)}
            className={`px-3 py-2 rounded-lg font-label-md text-label-md transition-colors cursor-pointer ${
              onlyLow
                ? 'bg-error-container text-error font-bold'
                : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'
            }`}
          >
            {onlyLow ? `Showing Low Stock (${lowCount})` : `Filter Low Stock (${lowCount})`}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setAddOpen(true)}
          className="px-4 py-2 rounded-lg bg-primary-container text-on-primary-container hover:bg-primary font-label-md font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]">add</span>
          <span>Register Spare Part SKU</span>
        </button>
      </div>

      {/* Parts Table */}
      <div className="bg-surface-container-low rounded-xl overflow-hidden shadow-lg">
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="bg-surface-container-lowest font-label-sm text-label-sm text-on-surface-variant uppercase tracking-wider">
              <tr>
                <th className="py-3 px-4">Part Number</th>
                <th className="py-3 px-4">Description &amp; Spec</th>
                <th className="py-3 px-4">Supplier</th>
                <th className="py-3 px-4">Bin</th>
                <th className="py-3 px-4 text-right">Unit Price</th>
                <th className="py-3 px-4 text-center">On-Hand Stock</th>
                <th className="py-3 px-4 text-right">Purchase Order</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-container font-body-sm text-on-surface">
              {visible.map((p) => {
                const isLow = p.stock_qty <= p.reorder_level;
                return (
                  <tr key={p.part_number} className="hover:bg-surface-container transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold text-secondary">{p.part_number}</td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-on-surface">{p.description}</div>
                      <div className="font-label-sm text-on-surface-variant">{p.spec_detail}</div>
                    </td>
                    <td className="py-3.5 px-4 text-on-surface-variant">{p.supplier}</td>
                    <td className="py-3.5 px-4 font-mono">{p.bin_location}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums">${p.unit_price.toFixed(2)}</td>
                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`px-2 py-0.5 rounded font-label-sm font-bold tabular-nums ${
                          p.stock_qty === 0
                            ? 'bg-error-container text-error'
                            : isLow
                              ? 'bg-primary-container/20 text-primary'
                              : 'bg-tertiary/15 text-tertiary'
                        }`}
                      >
                        {p.stock_qty} {p.unit_label} (Min {p.reorder_level})
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleRestock(p.part_number, p.unit_label === 'Liters' ? 80 : 10)}
                        className="px-3 py-1.5 rounded-lg bg-surface-container-high hover:bg-primary-container hover:text-on-primary-container text-primary font-label-sm font-semibold transition-colors cursor-pointer"
                      >
                        + Restock ({p.unit_label === 'Liters' ? '+80 L' : '+10'})
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Part Modal */}
      {addOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreatePart}
            className="bg-surface-container-low border border-outline-variant/40 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-headline-sm text-headline-sm text-on-surface font-bold">
                Register Spare Part SKU
              </h3>
              <button type="button" onClick={() => setAddOpen(false)} className="cursor-pointer text-on-surface-variant">
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Part Number (PK)</label>
                <input
                  required
                  value={partNum}
                  onChange={(e) => setPartNum(e.target.value)}
                  placeholder="SP-SNS-404"
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-mono"
                />
              </div>
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Bin Location</label>
                <input
                  value={binLoc}
                  onChange={(e) => setBinLoc(e.target.value)}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-mono"
                />
              </div>
            </div>
            <div>
              <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Description</label>
              <input
                required
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Piezo Tri-Axial Vibration Accelerometer"
                className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-body-md"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Spec Detail</label>
                <input
                  value={spec}
                  onChange={(e) => setSpec(e.target.value)}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-body-sm"
                />
              </div>
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Supplier</label>
                <input
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-body-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Initial Qty</label>
                <input
                  type="number"
                  min={0}
                  value={stockQty}
                  onChange={(e) => setStockQty(Number(e.target.value))}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-mono"
                />
              </div>
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Reorder Level</label>
                <input
                  type="number"
                  min={1}
                  value={reorderLvl}
                  onChange={(e) => setReorderLvl(Number(e.target.value))}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-mono"
                />
              </div>
              <div>
                <label className="font-label-sm text-on-surface-variant uppercase block mb-1">Unit Price ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(Number(e.target.value))}
                  className="w-full bg-surface-container p-2.5 rounded-lg text-on-surface font-mono"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-4 py-2 rounded-lg bg-surface-container text-on-surface font-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-primary-container text-on-primary-container font-label-md font-bold cursor-pointer"
              >
                Save SKU
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
