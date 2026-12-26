import { useState, useMemo } from 'react';
import { Customer, Order } from '../types';
import { formatCents, formatDateTime } from '../storage';
import { 
  Search, 
  Plus, 
  User, 
  Phone, 
  Mail, 
  Calendar, 
  DollarSign, 
  ShoppingBag, 
  FileText, 
  Pencil, 
  ExternalLink,
  ChevronRight
} from 'lucide-react';

interface CustomersViewProps {
  customers: Customer[];
  orders: Order[];
  onSaveCustomer: (customer: Customer) => void;
  onStartOrderForCustomer: (customer: Customer) => void;
  onViewOrderDetail: (order: Order) => void;
  onShowToast: (msg: string, type: 'success' | 'warning' | 'error') => void;
}

export function CustomersView({
  customers,
  orders,
  onSaveCustomer,
  onStartOrderForCustomer,
  onViewOrderDetail,
  onShowToast,
}: CustomersViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    customers.length > 0 ? customers[0].id : ''
  );

  // Customer Edit/Add Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [formName, setFormName] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formNotes, setFormNotes] = useState('');

  // Selected customer
  const selectedCustomer = useMemo(() => {
    return customers.find((c) => c.id === selectedCustomerId) || customers[0] || null;
  }, [customers, selectedCustomerId]);

  // Customer orders
  const customerOrders = useMemo(() => {
    if (!selectedCustomer) return [];
    return orders
      .filter((o) => o.customerId === selectedCustomer.id)
      .sort((a, b) => new Date(b.openedAt).getTime() - new Date(a.openedAt).getTime());
  }, [orders, selectedCustomer]);

  // Filtered customer directory
  const filteredCustomers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
    );
  }, [customers, searchQuery]);

  // Open modal
  const handleOpenModal = (c?: Customer) => {
    if (c) {
      setEditingCustomer(c);
      setFormName(c.name);
      setFormPhone(c.phone);
      setFormEmail(c.email);
      setFormNotes(c.serviceNotes);
    } else {
      setEditingCustomer(null);
      setFormName('');
      setFormPhone('');
      setFormEmail('');
      setFormNotes('');
    }
    setIsModalOpen(true);
  };

  // Save Customer
  const handleSave = () => {
    if (!formName.trim()) {
      onShowToast('Customer name is required', 'error');
      return;
    }

    const now = new Date().toISOString();
    const customerToSave: Customer = {
      id: editingCustomer ? editingCustomer.id : `cust-${Date.now()}`,
      name: formName.trim(),
      phone: formPhone.trim(),
      email: formEmail.trim(),
      serviceNotes: formNotes.trim(),
      orderCount: editingCustomer ? (editingCustomer.orderCount ?? editingCustomer.totalOrdersCount ?? 0) : 0,
      totalOrdersCount: editingCustomer ? (editingCustomer.totalOrdersCount ?? editingCustomer.orderCount ?? 0) : 0,
      netPaidCents: editingCustomer ? (editingCustomer.netPaidCents ?? editingCustomer.totalSpendCents ?? 0) : 0,
      totalSpendCents: editingCustomer ? (editingCustomer.totalSpendCents ?? editingCustomer.netPaidCents ?? 0) : 0,
      lastVisit: editingCustomer ? (editingCustomer.lastVisit ?? editingCustomer.lastVisitAt ?? null) : null,
      lastVisitAt: editingCustomer ? (editingCustomer.lastVisitAt ?? editingCustomer.lastVisit ?? null) : null,
      createdAt: editingCustomer?.createdAt || now,
    };

    onSaveCustomer(customerToSave);
    setSelectedCustomerId(customerToSave.id);
    setIsModalOpen(false);
    onShowToast(`Customer ${customerToSave.name} saved`, 'success');
  };

  // Quick save for service notes in profile panel
  const handleUpdateServiceNotes = (notes: string) => {
    if (!selectedCustomer) return;
    const updated: Customer = {
      ...selectedCustomer,
      serviceNotes: notes,
    };
    onSaveCustomer(updated);
  };

  return (
    <div className="flex-1 flex flex-col p-4 lg:p-6 max-w-[1440px] w-full mx-auto overflow-y-auto">
      {/* Header */}
      <div className="flex justify-between items-center pb-4 border-b border-[#DEDFD8]">
        <div>
          <h1 className="text-[24px] font-semibold text-[#282824] leading-tight">
            Customers
          </h1>
          <p className="text-[13px] text-[#63635D] mt-0.5">
            Customer directory, preferences, allergens, and complete visit histories
          </p>
        </div>

        <button
          onClick={() => handleOpenModal()}
          className="h-[38px] px-4 rounded-md bg-[#3D580B] text-white text-[13px] font-semibold hover:bg-[#314609] transition-colors flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          Add Customer
        </button>
      </div>

      {/* Two-Column Layout */}
      <div className="flex flex-col md:flex-row gap-6 my-4 flex-1 overflow-hidden">
        {/* Left Column: Customer Directory (320px) */}
        <div className="w-full md:w-[320px] flex flex-col gap-3 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-[#63635D] absolute left-3 top-3.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, phone, email..."
              className="h-[44px] pl-9 pr-3 w-full rounded-lg border border-[#DEDFD8] bg-white text-[13px] focus:outline-none focus:ring-2 focus:ring-[#3D580B]"
            />
          </div>

          <div className="flex-1 overflow-y-auto bg-white rounded-lg border border-[#DEDFD8] divide-y divide-[#DEDFD8]">
            {filteredCustomers.length === 0 ? (
              <div className="p-6 text-center text-[#63635D] text-[13px]">
                No customers found.
              </div>
            ) : (
              filteredCustomers.map((c) => {
                const isSelected = selectedCustomer?.id === c.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => setSelectedCustomerId(c.id)}
                    className={`w-full p-3 text-left flex items-start justify-between transition-colors ${
                      isSelected
                        ? 'bg-[#EDF3E4] border-l-4 border-[#3D580B]'
                        : 'hover:bg-[#F7F6F3]'
                    }`}
                  >
                    <div>
                      <span className="font-semibold text-[14px] text-[#282824] block">
                        {c.name}
                      </span>
                      <span className="text-[12px] text-[#63635D] block">
                        {c.phone || c.email}
                      </span>
                      {c.serviceNotes && (
                        <span className="text-[11px] text-[#825400] italic line-clamp-1 mt-0.5">
                          "{c.serviceNotes}"
                        </span>
                      )}
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#63635D] mt-1 shrink-0" />
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Customer Profile & Order History */}
        {selectedCustomer ? (
          <div className="flex-1 bg-white rounded-lg border border-[#DEDFD8] p-6 overflow-y-auto flex flex-col gap-6">
            {/* Profile Header */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pb-4 border-b border-[#DEDFD8]">
              <div>
                <div className="flex items-center gap-3">
                  <h2 className="text-[22px] font-bold text-[#282824]">
                    {selectedCustomer.name}
                  </h2>
                  <button
                    onClick={() => handleOpenModal(selectedCustomer)}
                    className="p-1 rounded text-[#63635D] hover:text-[#282824] hover:bg-[#F7F6F3]"
                    title="Edit profile"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-4 text-[13px] text-[#63635D] mt-1">
                  {selectedCustomer.phone && (
                    <span className="flex items-center gap-1">
                      <Phone className="w-3.5 h-3.5" />
                      {selectedCustomer.phone}
                    </span>
                  )}
                  {selectedCustomer.email && (
                    <span className="flex items-center gap-1">
                      <Mail className="w-3.5 h-3.5" />
                      {selectedCustomer.email}
                    </span>
                  )}
                </div>
              </div>

              {/* Start Order for Customer Button */}
              <button
                onClick={() => onStartOrderForCustomer(selectedCustomer)}
                className="h-[40px] px-4 rounded-md bg-[#3D580B] text-white text-[13px] font-semibold hover:bg-[#314609] transition-colors flex items-center gap-2"
              >
                <ShoppingBag className="w-4 h-4" />
                Start order for customer
              </button>
            </div>

            {/* Metrics Strip */}
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#63635D] block">
                  Total Spend
                </span>
                <span className="text-[20px] font-bold text-[#282824] tabular-nums">
                  {formatCents(selectedCustomer.totalSpendCents)}
                </span>
              </div>
              <div className="p-3 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#63635D] block">
                  Visits / Orders
                </span>
                <span className="text-[20px] font-bold text-[#282824] tabular-nums">
                  {selectedCustomer.totalOrdersCount}
                </span>
              </div>
              <div className="p-3 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#63635D] block">
                  Last Visit
                </span>
                <span className="text-[14px] font-semibold text-[#282824] mt-1 block">
                  {selectedCustomer.lastVisitAt
                    ? formatDateTime(selectedCustomer.lastVisitAt)
                    : 'Today'}
                </span>
              </div>
            </div>

            {/* Service Notes Field (Distinct, auto-saved, preferences & allergens) */}
            <div className="flex flex-col gap-1.5 p-4 rounded-lg bg-[#FFF2D1]/40 border border-[#825400]/20">
              <label className="text-[13px] font-bold text-[#825400] flex items-center gap-1.5">
                <FileText className="w-4 h-4" />
                Dedicated Service Notes (Preferences, Allergies, Seating)
              </label>
              <textarea
                rows={2}
                value={selectedCustomer.serviceNotes}
                onChange={(e) => handleUpdateServiceNotes(e.target.value)}
                placeholder="e.g. Nut allergy, prefers patio corner table, sparkling water on arrival"
                className="p-2.5 rounded border border-[#DEDFD8] bg-white text-[13px] text-[#282824] focus:ring-1 focus:ring-[#3D580B]"
              />
              <span className="text-[11px] text-[#63635D]">
                These notes persist across all visits and appear when linking this customer to an order.
              </span>
            </div>

            {/* Order History */}
            <div className="flex flex-col gap-3">
              <h3 className="font-bold text-[16px] text-[#282824]">
                Order History ({customerOrders.length})
              </h3>

              {customerOrders.length === 0 ? (
                <div className="p-6 text-center text-[#63635D] border border-dashed border-[#DEDFD8] rounded-lg text-[13px]">
                  No past orders recorded for this customer.
                </div>
              ) : (
                <div className="border border-[#DEDFD8] rounded-lg divide-y divide-[#DEDFD8]">
                  {customerOrders.map((ord) => {
                    const itemsSummary = ord.lines
                      .filter((l) => !l.voided)
                      .map((l) => `${l.quantity}x ${l.nameSnapshot}`)
                      .join(', ');

                    return (
                      <div
                        key={ord.id}
                        className="p-3.5 flex items-center justify-between hover:bg-[#F7F6F3] transition-colors"
                      >
                        <div className="flex-1 pr-4">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-[14px] text-[#282824]">
                              {ord.orderNumber}
                            </span>
                            <span className="text-[12px] text-[#63635D]">
                              • {formatDateTime(ord.openedAt)}
                            </span>
                            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#F7F6F3] text-[#63635D] border border-[#DEDFD8]">
                              {ord.type === 'dine_in' ? `Table ${ord.tableNumber}` : 'Takeaway'}
                            </span>
                          </div>
                          <p className="text-[13px] text-[#63635D] mt-1 line-clamp-1">
                            {itemsSummary || 'No items'}
                          </p>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="font-bold text-[15px] tabular-nums text-[#282824]">
                            {formatCents(ord.totalDueCents)}
                          </span>
                          <button
                            onClick={() => onViewOrderDetail(ord)}
                            className="h-[32px] px-2.5 rounded border border-[#DEDFD8] bg-white text-[12px] font-medium text-[#282824] hover:bg-[#F7F6F3] flex items-center gap-1"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Details
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 p-12 text-center text-[#63635D] bg-white rounded-lg border border-[#DEDFD8]">
            Select a customer from the directory to view details.
          </div>
        )}
      </div>

      {/* Customer Create/Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
          <div 
            className="bg-white rounded-lg border border-[#DEDFD8] w-full max-w-md p-6 flex flex-col gap-4"
            style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#DEDFD8]">
              <h3 className="font-semibold text-[17px] text-[#282824]">
                {editingCustomer ? 'Edit Customer' : 'New Customer'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-[#63635D] hover:text-[#282824]"
              >
                ✕
              </button>
            </div>

            <div className="flex flex-col gap-3 text-[13px]">
              <div>
                <label className="font-medium text-[#282824] block mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Clara Oswald"
                  className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] text-[13px]"
                />
              </div>

              <div>
                <label className="font-medium text-[#282824] block mb-1">
                  Phone Number
                </label>
                <input
                  type="text"
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  placeholder="e.g. (555) 342-1982"
                  className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] text-[13px]"
                />
              </div>

              <div>
                <label className="font-medium text-[#282824] block mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="e.g. clara@neighborhood.com"
                  className="h-[40px] px-3 w-full rounded border border-[#DEDFD8] text-[13px]"
                />
              </div>

              <div>
                <label className="font-medium text-[#282824] block mb-1">
                  Service Notes / Preferences / Allergies
                </label>
                <textarea
                  rows={3}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="e.g. Allergic to pine nuts, prefers Booth 4"
                  className="p-2.5 w-full rounded border border-[#DEDFD8] text-[13px]"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[#DEDFD8] flex justify-end gap-2">
              <button
                onClick={() => setIsModalOpen(false)}
                className="h-[40px] px-4 rounded border border-[#DEDFD8] text-[14px]"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                className="h-[40px] px-5 rounded bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609]"
              >
                Save customer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
