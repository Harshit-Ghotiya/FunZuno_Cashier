import { useEffect, useState } from 'react';
import { RestaurantSettings, Operator } from '../types';
import { AppUpdaterController } from '../hooks/useAppUpdater';
import {
  isDesktopPrinterAvailable,
  listPrinters,
  PrinterInfo,
  testPrintReceipt,
} from '../lib/printer';
import { 
  Building2, 
  Percent, 
  Printer,
  RefreshCw,
  Receipt, 
  Users, 
  Database, 
  Download, 
  RotateCcw, 
  Plus, 
  Pencil, 
  Trash2, 
  AlertTriangle,
  Check,
  CheckCircle2,
  CloudDownload
} from 'lucide-react';

interface SettingsViewProps {
  settings: RestaurantSettings;
  operators: Operator[];
  storageBytesUsed: number;
  updater: AppUpdaterController;
  menuItemCount: number;
  photoCount: number;
  onSyncBundledMenu: () => void;
  onSaveSettings: (settings: RestaurantSettings) => void;
  onSaveOperators: (operators: Operator[]) => void;
  onExportCSV: (type: 'orders' | 'history' | 'payments' | 'shifts' | 'menu' | 'customers') => void;
  onResetDemoData: () => void;
  onShowToast: (msg: string, type: 'success' | 'warning' | 'error' | 'info') => void;
}

export function SettingsView({
  settings,
  operators,
  storageBytesUsed,
  updater,
  menuItemCount,
  photoCount,
  onSyncBundledMenu,
  onSaveSettings,
  onSaveOperators,
  onExportCSV,
  onResetDemoData,
  onShowToast,
}: SettingsViewProps) {
  // Local form state for settings
  const [name, setName] = useState(settings.restaurantName || settings.name || 'Cafe POS');
  const [address, setAddress] = useState(settings.address || '');
  const [phone, setPhone] = useState(settings.phone || '');
  const [taxRatePercent, setTaxRatePercent] = useState(settings.taxRatePercent.toString());
  const [serviceChargeEnabled, setServiceChargeEnabled] = useState(settings.serviceChargeEnabled);
  const [serviceChargePercent, setServiceChargePercent] = useState(settings.serviceChargePercent.toString());
  const [receiptHeader, setReceiptHeader] = useState(settings.receiptHeader || '');
  const [receiptFooter, setReceiptFooter] = useState(settings.receiptFooter || '');
  const [receiptTaxId, setReceiptTaxId] = useState(settings.receiptTaxId || '');
  const [kdsWarnMinutes, setKdsWarnMinutes] = useState(String(settings.kdsWarnMinutes ?? 8));
  const [kdsLateMinutes, setKdsLateMinutes] = useState(String(settings.kdsLateMinutes ?? 15));
  const [kdsError, setKdsError] = useState('');
  const [registerTileStyle, setRegisterTileStyle] = useState<'photo' | 'compact'>(
    settings.registerTileStyle ?? 'compact'
  );
  const [printerName, setPrinterName] = useState(settings.printerName || '');
  const [autoPrintOnPay, setAutoPrintOnPay] = useState(Boolean(settings.autoPrintOnPay));
  const [printers, setPrinters] = useState<PrinterInfo[]>([]);
  const [loadingPrinters, setLoadingPrinters] = useState(false);
  const [testingPrint, setTestingPrint] = useState(false);

  const desktopPrinterReady = isDesktopPrinterAvailable();

  const refreshPrinters = async () => {
    if (!desktopPrinterReady) return;
    setLoadingPrinters(true);
    try {
      const found = await listPrinters();
      setPrinters(found);
    } catch (err) {
      onShowToast(
        err instanceof Error ? err.message : 'Failed to list printers',
        'error'
      );
    } finally {
      setLoadingPrinters(false);
    }
  };

  useEffect(() => {
    if (desktopPrinterReady) {
      refreshPrinters();
    }
  }, [desktopPrinterReady]);

  const handleTestPrint = async () => {
    setTestingPrint(true);
    try {
      const res = await testPrintReceipt(
        { ...settings, name: name.trim() || 'Cafe POS', printerName },
        printerName
      );
      onShowToast(res.message, res.ok ? 'success' : 'warning');
    } catch (err) {
      onShowToast(
        err instanceof Error ? err.message : String(err),
        'error'
      );
    } finally {
      setTestingPrint(false);
    }
  };

  // Operator modal state
  const [isOpModalOpen, setIsOpModalOpen] = useState(false);
  const [editingOp, setEditingOp] = useState<Operator | null>(null);
  const [opName, setOpName] = useState('');
  const [opRole, setOpRole] = useState<'manager' | 'server' | 'cashier'>('server');
  const [opPin, setOpPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [pinError, setPinError] = useState('');

  // Reset confirmation state
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);

  // Save Settings handler
  const handleSaveAllSettings = () => {
    const parsedTax = parseFloat(taxRatePercent);
    const parsedSC = parseFloat(serviceChargePercent);
    const parsedWarn = parseInt(kdsWarnMinutes, 10);
    const parsedLate = parseInt(kdsLateMinutes, 10);

    if (isNaN(parsedTax) || parsedTax < 0) {
      onShowToast('Enter a valid tax rate percentage', 'error');
      return;
    }

    if (isNaN(parsedWarn) || parsedWarn < 1 || parsedWarn > 60 || isNaN(parsedLate) || parsedLate <= parsedWarn) {
      setKdsError('Late must be more than Watch.');
      return;
    }
    setKdsError('');

    const updated: RestaurantSettings = {
      ...settings,
      name: name.trim() || 'Cafe POS',
      restaurantName: name.trim() || 'Cafe POS',
      address: address.trim(),
      phone: phone.trim(),
      taxRatePercent: parsedTax,
      serviceChargeEnabled,
      serviceChargePercent: isNaN(parsedSC) ? 0 : parsedSC,
      receiptHeader: receiptHeader.trim(),
      receiptFooter: receiptFooter.trim(),
      receiptTaxId: receiptTaxId.trim(),
      kdsWarnMinutes: parsedWarn,
      kdsLateMinutes: parsedLate,
      registerTileStyle,
      printerName: printerName.trim(),
      autoPrintOnPay,
    };

    onSaveSettings(updated);
    onShowToast('Settings updated successfully', 'success');
  };

  // Add / Edit Operator
  const handleOpenOpModal = (op?: Operator) => {
    if (op) {
      setEditingOp(op);
      setOpName(op.name);
      setOpRole(op.role || 'server');
      setOpPin(op.pin || '1234');
    } else {
      setEditingOp(null);
      setOpName('');
      setOpRole('server');
      setOpPin('1234');
    }
    setPinError('');
    setShowPin(false);
    setIsOpModalOpen(true);
  };

  const handleSaveOperator = () => {
    if (!opName.trim()) {
      onShowToast('Operator name is required', 'error');
      return;
    }
    if (!/^\d{4}$/.test(opPin.trim())) {
      setPinError('PIN must be 4 digits.');
      return;
    }
    setPinError('');

    const words = opName.trim().split(/\s+/);
    const initials = words.length > 1 
      ? (words[0][0] + words[words.length - 1][0]).toUpperCase()
      : opName.trim().slice(0, 2).toUpperCase();

    let updated: Operator[];
    if (editingOp) {
      updated = operators.map((o) =>
        o.id === editingOp.id
          ? { ...o, name: opName.trim(), initials, role: opRole, pin: opPin.trim() }
          : o
      );
    } else {
      const newOp: Operator = {
        id: `op-${Date.now()}`,
        name: opName.trim(),
        initials,
        role: opRole,
        pin: opPin.trim(),
        active: true,
      };
      updated = [...operators, newOp];
    }

    onSaveOperators(updated);
    setIsOpModalOpen(false);
    onShowToast(`Operator ${opName} saved`, 'success');
  };

  const handleDeleteOperator = (opId: string) => {
    if (operators.length <= 1) {
      onShowToast('Cannot delete the last remaining operator', 'error');
      return;
    }
    const updated = operators.filter((o) => o.id !== opId);
    onSaveOperators(updated);
    onShowToast('Operator removed', 'info');
  };

  return (
    <div className="flex-1 flex flex-col p-4 lg:p-6 max-w-[1440px] w-full mx-auto overflow-y-auto">
      {/* Header */}
      <div className="flex justify-between items-center pb-4 border-b border-[#DEDFD8]">
        <div>
          <h1 className="text-[24px] font-semibold text-[#282824] leading-tight">
            Settings
          </h1>
          <p className="text-[13px] text-[#63635D] mt-0.5">
            Store identity, tax rules, receipts, staff access, and data backups
          </p>
        </div>

        <button
          onClick={handleSaveAllSettings}
          className="h-[40px] px-5 rounded-md bg-[#3D580B] text-white text-[13px] font-semibold hover:bg-[#314609] transition-colors"
        >
          Save Changes
        </button>
      </div>

      <div className="my-6 flex flex-col gap-8">
        {/* 0. TVS Thermal Printer (80mm ESC/POS) */}
        <div className="bg-white rounded-lg border border-[#DEDFD8] p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between pb-2 border-b border-[#DEDFD8] flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <Printer className="w-5 h-5 text-[#3D580B]" />
              <h2 className="text-[17px] font-bold text-[#282824]">
                TVS Thermal Printer (80mm ESC/POS)
              </h2>
            </div>
            <span
              className={`text-[12px] font-semibold px-2.5 py-1 rounded-full ${
                desktopPrinterReady
                  ? 'bg-[#EAF5EE] text-[#256044]'
                  : 'bg-[#FFF2D1] text-[#825400]'
              }`}
            >
              {desktopPrinterReady
                ? 'Desktop Silent ESC/POS Ready'
                : 'Browser Print Mode (80mm CSS)'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px] items-end">
            <div>
              <label className="font-medium text-[#282824] block mb-1">
                Receipt Printer (TVS RP 3200 Lite / POS-80)
              </label>
              <div className="flex gap-2">
                <select
                  value={printerName}
                  onChange={(e) => setPrinterName(e.target.value)}
                  disabled={!desktopPrinterReady}
                  className="h-[40px] px-3 flex-1 rounded border border-[#DEDFD8] text-[14px] bg-white disabled:bg-[#F7F6F3]"
                >
                  <option value="">System Default Printer</option>
                  {printers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name}
                      {p.isDefault ? ' (Default)' : ''} — {p.status}
                    </option>
                  ))}
                  {printerName &&
                    !printers.some((p) => p.name === printerName) && (
                      <option value={printerName}>{printerName}</option>
                    )}
                </select>
                {desktopPrinterReady && (
                  <button
                    type="button"
                    onClick={refreshPrinters}
                    disabled={loadingPrinters}
                    className="h-[40px] px-3 rounded border border-[#DEDFD8] bg-[#F7F6F3] hover:bg-[#EFE9DF] text-[#282824] flex items-center gap-1.5"
                    title="Refresh installed printers"
                  >
                    <RefreshCw className={`w-4 h-4 ${loadingPrinters ? 'animate-spin' : ''}`} />
                    Refresh
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              <button
                type="button"
                onClick={handleTestPrint}
                disabled={testingPrint}
                className="h-[40px] px-4 rounded-md bg-[#282824] text-white text-[13px] font-medium hover:bg-black transition-colors flex items-center gap-1.5 disabled:opacity-50"
              >
                <Printer className="w-4 h-4" />
                {testingPrint ? 'Printing...' : 'Test Print (80mm)'}
              </button>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoPrintOnPay}
                  onChange={(e) => setAutoPrintOnPay(e.target.checked)}
                  className="text-[#3D580B] focus:ring-[#3D580B]"
                />
                <span className="text-[13px] font-semibold text-[#282824]">
                  Auto-print receipt after payment
                </span>
              </label>
            </div>
          </div>
        </div>

        {/* 0b. Signed App, Menu & Photo Updates */}
        <div className="bg-white rounded-lg border border-[#DEDFD8] p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between pb-2 border-b border-[#DEDFD8] flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <CloudDownload className="w-5 h-5 text-[#3D580B]" />
              <h2 className="text-[17px] font-bold text-[#282824]">
                App, Menu &amp; Photo Updates (GitHub Releases)
              </h2>
            </div>
            <span
              className={`text-[12px] font-semibold px-2.5 py-1 rounded-full tabular-nums ${
                updater.badgeTone === 'ok'
                  ? 'bg-[#EAF5EE] text-[#256044]'
                  : updater.badgeTone === 'info'
                    ? 'bg-[#EDF3E4] text-[#3D580B]'
                    : updater.badgeTone === 'warn'
                      ? 'bg-[#FFF2D1] text-[#825400]'
                      : updater.badgeTone === 'danger'
                        ? 'bg-[#FDECEC] text-[#AD3030]'
                        : 'bg-[#F7F6F3] text-[#282824]'
              }`}
            >
              {updater.badgeLabel}
            </span>
          </div>

          <p className="text-[13px] text-[#63635D] leading-relaxed">
            {updater.statusMessage}
          </p>

          {updater.pendingUpdate?.available && updater.pendingUpdate.body && (
            <div className="rounded-lg border border-[#DEDFD8] bg-[#F7F6F3] p-3 text-[12px] text-[#282824] whitespace-pre-wrap">
              {updater.pendingUpdate.body}
            </div>
          )}

          {(updater.status === 'downloading' ||
            updater.status === 'installing' ||
            updater.status === 'restarting') && (
            <div className="h-2.5 w-full rounded-full bg-[#EFE9DF] overflow-hidden">
              <div
                className="h-full bg-[#3D580B] transition-all duration-200 rounded-full"
                style={{
                  width: `${
                    typeof updater.progress?.percent === 'number'
                      ? Math.max(0, Math.min(100, updater.progress.percent))
                      : updater.status === 'downloading'
                        ? 20
                        : 100
                  }%`,
                }}
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2.5 flex-wrap">
              {updater.isDesktop && (
                <button
                  type="button"
                  disabled={updater.isBusy}
                  onClick={() => void updater.checkForUpdates()}
                  className="h-[40px] px-4 rounded-md bg-[#282824] text-white text-[13px] font-semibold hover:bg-black transition-colors flex items-center gap-1.5 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${updater.status === 'checking' ? 'animate-spin' : ''}`}
                  />
                  {updater.status === 'checking' ? 'Checking...' : 'Check for Updates'}
                </button>
              )}

              {updater.isDesktop && updater.pendingUpdate?.available && (
                <button
                  type="button"
                  disabled={updater.isBusy}
                  onClick={() => void updater.installUpdate()}
                  className="h-[40px] px-4 rounded-md bg-[#3D580B] text-white text-[13px] font-semibold hover:bg-[#314609] transition-colors flex items-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Download &amp; Install Update
                </button>
              )}

              <button
                type="button"
                disabled={updater.isBusy}
                onClick={onSyncBundledMenu}
                className="h-[40px] px-4 rounded-md border border-[#DEDFD8] bg-[#F7F6F3] text-[#282824] text-[13px] font-semibold hover:bg-[#EFE9DF] transition-colors flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className="w-4 h-4 text-[#3D580B]" />
                Re-sync Bundled Menu
              </button>
            </div>

            <span className="text-[12px] text-[#63635D] tabular-nums">
              Active catalog: {menuItemCount} items · {photoCount} dish photos
            </span>
          </div>
        </div>

        {/* 1. Restaurant Identity */}
        <div className="bg-white rounded-lg border border-[#DEDFD8] p-6 flex flex-col gap-4">
          <div className="flex items-center gap-2 pb-2 border-b border-[#DEDFD8]">
            <Building2 className="w-5 h-5 text-[#3D580B]" />
            <h2 className="text-[17px] font-bold text-[#282824]">
              Restaurant Identity
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px]">
            <div>
              <label className="font-medium text-[#282824] block mb-1">
                Restaurant Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] text-[14px]"
              />
            </div>

            <div>
              <label className="font-medium text-[#282824] block mb-1">
                Phone Number
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] text-[14px]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="font-medium text-[#282824] block mb-1">
                Address
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] text-[14px]"
              />
            </div>

            <div>
              <label className="font-medium text-[#282824] block mb-1">
                Currency
              </label>
              <input
                type="text"
                disabled
                value="INR (₹)"
                className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] bg-[#F7F6F3] text-[13px] text-[#63635D]"
              />
            </div>

            <div>
              <label className="font-medium text-[#282824] block mb-1">
                Service Timezone
              </label>
              <input
                type="text"
                disabled
                value={settings.timezone}
                className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] bg-[#F7F6F3] text-[13px] text-[#63635D]"
              />
            </div>
          </div>
        </div>

        {/* 2. Tax & Service Charge */}
        <div className="bg-white rounded-lg border border-[#DEDFD8] p-6 flex flex-col gap-4">
          <div className="flex items-center gap-2 pb-2 border-b border-[#DEDFD8]">
            <Percent className="w-5 h-5 text-[#3D580B]" />
            <h2 className="text-[17px] font-bold text-[#282824]">
              Tax & Service Charge
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px]">
            <div>
              <label className="font-medium text-[#282824] block mb-1">
                Tax Rate % (leave 0 for Non-GST)
              </label>
              <input
                type="number"
                step="0.01"
                value={taxRatePercent}
                onChange={(e) => setTaxRatePercent(e.target.value)}
                className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] text-[14px] font-bold tabular-nums"
              />
              <span className="text-[11px] text-[#63635D] mt-0.5 block">
                Applied to standard tax-treated menu items.
              </span>
            </div>

            <div className="flex flex-col gap-2">
              <label className="font-medium text-[#282824] block">
                Service Charge (Auto-Gratuity)
              </label>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={serviceChargeEnabled}
                    onChange={(e) => setServiceChargeEnabled(e.target.checked)}
                    className="text-[#3D580B] focus:ring-[#3D580B]"
                  />
                  <span className="text-[13px] font-semibold text-[#282824]">
                    Enable service charge
                  </span>
                </label>

                {serviceChargeEnabled && (
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      step="0.5"
                      value={serviceChargePercent}
                      onChange={(e) => setServiceChargePercent(e.target.value)}
                      className="h-[36px] w-20 px-2 rounded border border-[#DEDFD8] text-[13px] font-bold text-center tabular-nums"
                    />
                    <span className="text-[13px] text-[#63635D]">%</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 3. Receipt Customization */}
        <div className="bg-white rounded-lg border border-[#DEDFD8] p-6 flex flex-col gap-4">
          <div className="flex items-center gap-2 pb-2 border-b border-[#DEDFD8]">
            <Receipt className="w-5 h-5 text-[#3D580B]" />
            <h2 className="text-[17px] font-bold text-[#282824]">
              Printed Receipt Customization
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px]">
            <div>
              <label className="font-medium text-[#282824] block mb-1">
                Receipt Tax ID / Registration #
              </label>
              <input
                type="text"
                value={receiptTaxId}
                onChange={(e) => setReceiptTaxId(e.target.value)}
                className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] text-[14px]"
              />
            </div>

            <div>
              <label className="font-medium text-[#282824] block mb-1">
                Header Greeting
              </label>
              <input
                type="text"
                value={receiptHeader}
                onChange={(e) => setReceiptHeader(e.target.value)}
                className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] text-[14px]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="font-medium text-[#282824] block mb-1">
                Footer Message
              </label>
              <input
                type="text"
                value={receiptFooter}
                onChange={(e) => setReceiptFooter(e.target.value)}
                className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] text-[14px]"
              />
            </div>
          </div>
        </div>

        {/* 4. Staff Operators Manager */}
        <div className="bg-white rounded-lg border border-[#DEDFD8] p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between pb-2 border-b border-[#DEDFD8]">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-[#3D580B]" />
              <h2 className="text-[17px] font-bold text-[#282824]">
                Staff Operators ({operators.length})
              </h2>
            </div>
            <button
              onClick={() => handleOpenOpModal()}
              className="h-[34px] px-3 rounded-md bg-[#282824] text-white text-[12px] font-semibold hover:bg-black flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Operator
            </button>
          </div>

          <div className="border border-[#DEDFD8] rounded-lg divide-y divide-[#DEDFD8]">
            {operators.map((op) => (
              <div
                key={op.id}
                className="p-3.5 flex items-center justify-between hover:bg-[#F7F6F3]"
              >
                <div>
                  <span className="font-bold text-[14px] text-[#282824]">
                    {op.name}
                  </span>
                  <div className="flex items-center gap-2 text-[12px] text-[#63635D] mt-0.5">
                    <span className="capitalize font-medium">{op.role || 'Staff'}</span>
                    <span>• PIN: ••••</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleOpenOpModal(op)}
                    className="p-1.5 rounded text-[#63635D] hover:text-[#282824] hover:bg-[#DEDFD8]"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  {operators.length > 1 && (
                    <button
                      onClick={() => handleDeleteOperator(op.id)}
                      className="p-1.5 rounded text-[#AD3030] hover:bg-[#FDECEC]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Kitchen display & Register */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-lg border border-[#DEDFD8] p-6 flex flex-col gap-4">
            <h2 className="text-[17px] font-bold text-[#282824] pb-2 border-b border-[#DEDFD8]">
              Kitchen display
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="kds-warn" className="text-[13px] font-medium text-[#282824] block mb-1">
                  Watch after (minutes)
                </label>
                <input
                  id="kds-warn"
                  type="number"
                  min={1}
                  max={60}
                  value={kdsWarnMinutes}
                  onChange={(e) => {
                    setKdsWarnMinutes(e.target.value);
                    setKdsError('');
                  }}
                  className="h-11 px-3 w-full rounded-[6px] border border-[#DEDFD8] text-[14px] tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="kds-late" className="text-[13px] font-medium text-[#282824] block mb-1">
                  Late after (minutes)
                </label>
                <input
                  id="kds-late"
                  type="number"
                  min={2}
                  max={120}
                  value={kdsLateMinutes}
                  onChange={(e) => {
                    setKdsLateMinutes(e.target.value);
                    setKdsError('');
                  }}
                  className="h-11 px-3 w-full rounded-[6px] border border-[#DEDFD8] text-[14px] tabular-nums"
                />
              </div>
            </div>
            {kdsError && <p className="text-[12px] text-[#AD3030]">{kdsError}</p>}
          </div>

          <div className="bg-white rounded-lg border border-[#DEDFD8] p-6 flex flex-col gap-4">
            <h2 className="text-[17px] font-bold text-[#282824] pb-2 border-b border-[#DEDFD8]">
              Register
            </h2>
            <div className="space-y-2">
              <span className="text-[13px] font-medium text-[#282824] block">Tile style</span>
              <div className="grid grid-cols-2 gap-2.5">
                <label className={`h-11 px-3 rounded-[6px] border flex items-center gap-2 text-[13px] font-semibold cursor-pointer ${registerTileStyle === 'photo' ? 'bg-[#EDF3E4] border-[#3D580B] text-[#3D580B]' : 'border-[#DEDFD8]'}`}>
                  <input
                    type="radio"
                    name="tile-style"
                    checked={registerTileStyle === 'photo'}
                    onChange={() => setRegisterTileStyle('photo')}
                    className="accent-[#3D580B]"
                  />
                  <span>Photo tiles</span>
                </label>
                <label className={`h-11 px-3 rounded-[6px] border flex items-center gap-2 text-[13px] font-semibold cursor-pointer ${registerTileStyle === 'compact' ? 'bg-[#EDF3E4] border-[#3D580B] text-[#3D580B]' : 'border-[#DEDFD8]'}`}>
                  <input
                    type="radio"
                    name="tile-style"
                    checked={registerTileStyle === 'compact'}
                    onChange={() => setRegisterTileStyle('compact')}
                    className="accent-[#3D580B]"
                  />
                  <span>Compact text tiles</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* 5. Backup, CSV Export & Demo Reset */}
        <div className="bg-white rounded-lg border border-[#DEDFD8] p-6 flex flex-col gap-5">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#DEDFD8]">
            <div className="flex items-center gap-2">
              <Database className="w-5 h-5 text-[#3D580B]" />
              <h2 className="text-[17px] font-bold text-[#282824]">Data</h2>
            </div>
            <span className="text-[12px] text-[#63635D] tabular-nums">
              Storage used: {Math.round(storageBytesUsed / 1024).toLocaleString('en-US')} KB of about 5,000 KB
            </span>
          </div>

          <p className="text-[13px] text-[#63635D]">
            Everything Counter records is stored in this browser's localStorage. Clearing site data or using another browser starts fresh.
          </p>

          {/* CSV Exports */}
          <div>
            <span className="text-[13px] font-bold text-[#282824] block mb-2">
              Export Records (CSV Format)
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => onExportCSV('orders')}
                className="h-[44px] px-3.5 rounded-md border border-[#DEDFD8] bg-white text-[13px] font-medium hover:bg-[#F7F6F3] flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#63635D]" />
                Orders CSV
              </button>
              <button
                onClick={() => onExportCSV('history')}
                className="h-[44px] px-3.5 rounded-md border border-[#DEDFD8] bg-white text-[13px] font-medium hover:bg-[#F7F6F3] flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#63635D]" />
                Order history (14 days)
              </button>
              <button
                onClick={() => onExportCSV('payments')}
                className="h-[38px] px-3.5 rounded-md border border-[#DEDFD8] bg-white text-[13px] font-medium hover:bg-[#F7F6F3] flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#63635D]" />
                Payments CSV
              </button>
              <button
                onClick={() => onExportCSV('shifts')}
                className="h-[38px] px-3.5 rounded-md border border-[#DEDFD8] bg-white text-[13px] font-medium hover:bg-[#F7F6F3] flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#63635D]" />
                Shifts CSV
              </button>
              <button
                onClick={() => onExportCSV('menu')}
                className="h-[38px] px-3.5 rounded-md border border-[#DEDFD8] bg-white text-[13px] font-medium hover:bg-[#F7F6F3] flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#63635D]" />
                Menu Items CSV
              </button>
              <button
                onClick={() => onExportCSV('customers')}
                className="h-[38px] px-3.5 rounded-md border border-[#DEDFD8] bg-white text-[13px] font-medium hover:bg-[#F7F6F3] flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-[#63635D]" />
                Customers CSV
              </button>
            </div>
          </div>

          {/* Reset Demo Data */}
          <div className="pt-4 border-t border-[#DEDFD8] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <span className="font-bold text-[14px] text-[#AD3030] block">
                Reset to Demo Seed State
              </span>
              <span className="text-[12px] text-[#63635D]">
                Restores the initial 30 menu items, 12 tables, customers, and seed history.
              </span>
            </div>

            <button
              onClick={() => setIsResetConfirmOpen(true)}
              className="h-[38px] px-4 rounded-md border border-[#AD3030] text-[#AD3030] text-[13px] font-semibold hover:bg-[#FDECEC] transition-colors flex items-center gap-1.5 shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              Reset Demo State
            </button>
          </div>
        </div>
      </div>

      {/* Operator Add/Edit Modal */}
      {isOpModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div 
            className="bg-white rounded-lg border border-[#DEDFD8] w-full max-w-sm p-6 flex flex-col gap-4"
            style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#DEDFD8]">
              <h3 className="font-semibold text-[17px] text-[#282824]">
                {editingOp ? 'Edit Operator' : 'New Staff Operator'}
              </h3>
              <button
                onClick={() => setIsOpModalOpen(false)}
                className="text-[#63635D] hover:text-[#282824]"
              >
                ✕
              </button>
            </div>

            <div className="flex flex-col gap-3 text-[13px]">
              <div>
                <label className="font-medium text-[#282824] block mb-1">
                  Name *
                </label>
                <input
                  type="text"
                  value={opName}
                  onChange={(e) => setOpName(e.target.value)}
                  placeholder="e.g. Maya Lin"
                  className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] text-[13px]"
                />
              </div>

              <div>
                <label className="font-medium text-[#282824] block mb-1">
                  Role
                </label>
                <select
                  value={opRole}
                  onChange={(e) => setOpRole(e.target.value as any)}
                  className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] text-[13px] bg-white capitalize"
                >
                  <option value="server">Server</option>
                  <option value="cashier">Cashier</option>
                  <option value="manager">Manager</option>
                </select>
              </div>

              <div>
                <label className="font-medium text-[#282824] block mb-1">
                  Operator Passcode / PIN (4 digits) *
                </label>
                <div className="flex gap-2">
                  <input
                    type={showPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={4}
                    value={opPin}
                    onChange={(e) => {
                      setOpPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                      setPinError('');
                    }}
                    placeholder="1234"
                    className="h-[44px] px-3 flex-1 rounded border border-[#DEDFD8] text-[14px] tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin((s) => !s)}
                    className="h-[44px] px-3 rounded border border-[#DEDFD8] text-[13px] font-semibold text-[#282824]"
                  >
                    {showPin ? 'Hide' : 'Show'}
                  </button>
                </div>
                {pinError && <p className="mt-1 text-[12px] text-[#AD3030]">{pinError}</p>}
              </div>
            </div>

            <div className="pt-3 border-t border-[#DEDFD8] flex justify-end gap-2">
              <button
                onClick={() => setIsOpModalOpen(false)}
                className="h-[40px] px-4 rounded border border-[#DEDFD8] text-[14px]"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveOperator}
                className="h-[40px] px-5 rounded bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609]"
              >
                Save operator
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Confirmation Dialog */}
      {isResetConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div 
            className="bg-white rounded-lg border border-[#DEDFD8] w-full max-w-md p-6 flex flex-col gap-4"
            style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
          >
            <div className="flex items-center gap-2 text-[#AD3030]">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="font-semibold text-[17px] text-[#282824]">
                Confirm Reset to Demo State?
              </h3>
            </div>
            <p className="text-[13px] text-[#63635D]">
              This replaces every order, reservation, rule and stock count with the sample restaurant, dated today. Your changes will be lost.
            </p>
            <div className="pt-3 border-t border-[#DEDFD8] flex justify-end gap-2">
              <button
                onClick={() => setIsResetConfirmOpen(false)}
                className="h-[44px] px-4 rounded border border-[#DEDFD8] text-[14px]"
              >
                Keep my data
              </button>
              <button
                onClick={() => {
                  onResetDemoData();
                  setIsResetConfirmOpen(false);
                }}
                className="h-[44px] px-5 rounded bg-[#AD3030] text-white text-[14px] font-semibold hover:bg-[#8f2525]"
              >
                Reset demo data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
