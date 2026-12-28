import React, { useState } from 'react';
import { ActiveNav, Operator, Shift } from '../types';
import { useNow } from '../hooks/useNow';
import { formatClock } from '../lib/time';
import {
  ChartColumn,
  ChefHat,
  ChevronDown,
  Clock,
  Download,
  Grid2x2,
  Menu as HamburgerIcon,
  ReceiptText,
  RefreshCw,
  Settings as SettingsIcon,
  SquareAsterisk,
  UtensilsCrossed,
  X,
} from 'lucide-react';

interface NavigationProps {
  activeNav: ActiveNav;
  onSelectNav: (nav: ActiveNav) => void;
  restaurantName?: string;
  operators: Operator[];
  activeOperator: Operator;
  onSelectOperator: (operatorId: string) => void;
  currentShift: Shift | undefined;
  openOrdersCount?: number;
  activeTicketsCount?: number;
  inventoryAlertCount?: number;
  happyHourLive?: boolean;
  onOpenUpdates?: () => void;
  hasUpdateAvailable?: boolean;
  isUpdating?: boolean;
  children?: React.ReactNode;
}

interface NavItemDef {
  id: ActiveNav;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_GROUPS: Array<{ title: string; items: NavItemDef[] }> = [
  {
    title: 'Service',
    items: [
      { id: 'register', label: 'Register', icon: SquareAsterisk },
      { id: 'orders', label: 'Orders', icon: ReceiptText },
      { id: 'kitchen', label: 'Kitchen', icon: ChefHat },
      { id: 'tables', label: 'Tables', icon: Grid2x2 },
    ],
  },
  {
    title: 'Manage',
    items: [
      { id: 'menu', label: 'Menu', icon: UtensilsCrossed },
      { id: 'reports', label: 'Reports', icon: ChartColumn },
      { id: 'shifts', label: 'Shifts', icon: Clock },
      { id: 'settings', label: 'Settings', icon: SettingsIcon },
    ],
  },
];

export function Navigation({
  activeNav,
  onSelectNav,
  restaurantName = 'Zuno Star Cafe',
  operators,
  activeOperator,
  onSelectOperator,
  currentShift,
  openOrdersCount = 0,
  activeTicketsCount = 0,
  inventoryAlertCount = 0,
  happyHourLive = false,
  onOpenUpdates,
  hasUpdateAvailable = false,
  isUpdating = false,
  children,
}: NavigationProps) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [operatorDropdownOpen, setOperatorDropdownOpen] = useState(false);
  const now = useNow(30000);

  const currentDateFormatted = now.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const handleNavClick = (nav: ActiveNav) => {
    onSelectNav(nav);
    setMobileDrawerOpen(false);
  };

  const getBadge = (id: ActiveNav) => {
    if (id === 'orders' && openOrdersCount > 0) {
      return {
        count: openOrdersCount,
        aria: `${openOrdersCount} open orders`,
        cls: 'bg-[#3D580B] text-white',
        dotCls: 'bg-[#3D580B]',
      };
    }
    if (id === 'kitchen' && activeTicketsCount > 0) {
      return {
        count: activeTicketsCount,
        aria: `${activeTicketsCount} active tickets`,
        cls: 'bg-[#3D580B] text-white',
        dotCls: 'bg-[#3D580B]',
      };
    }
    if (id === 'inventory' && inventoryAlertCount > 0) {
      return {
        count: inventoryAlertCount,
        aria: `${inventoryAlertCount} inventory alerts`,
        cls: 'bg-[#FFF2D1] text-[#825400] border border-[#825400]/40',
        dotCls: 'bg-[#825400]',
      };
    }
    if (id === 'discounts' && happyHourLive) {
      return {
        count: null,
        aria: 'Happy hour live',
        cls: 'bg-[#3D580B]',
        dotCls: 'bg-[#3D580B]',
      };
    }
    return null;
  };

  const renderNavItems = (isDrawer: boolean) =>
    NAV_GROUPS.map((group, gIdx) => (
      <div key={group.title} className={gIdx > 0 ? 'mt-1' : ''}>
        {isDrawer ? (
          <div className="px-3 pt-4 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#63635D]">
            {group.title}
          </div>
        ) : (
          <>
            <div className="hidden lg:block px-3 pt-4 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[#63635D]">
              {group.title}
            </div>
            {gIdx > 0 && (
              <div className="hidden md:block lg:hidden w-6 h-px bg-[#DEDFD8] mx-auto my-2" />
            )}
          </>
        )}

        <div className="flex flex-col gap-0.5">
          {group.items.map((item) => {
            const Icon = item.icon;
            const isSelected = activeNav === item.id;
            const badge = getBadge(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                title={!isDrawer ? item.label : undefined}
                aria-current={isSelected ? 'page' : undefined}
                className={`h-[44px] w-full rounded-md flex items-center px-3 gap-3 transition-colors relative text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B] ${
                  isSelected
                    ? 'bg-[#EDF3E4] text-[#3D580B] font-semibold'
                    : 'text-[#282824] hover:bg-[#F7F6F3] font-normal'
                }`}
              >
                {isSelected && (
                  <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] bg-[#3D580B] rounded-r" />
                )}
                <span className="relative shrink-0">
                  <Icon
                    className={`w-5 h-5 ${
                      isSelected ? 'text-[#3D580B]' : 'text-[#63635D]'
                    }`}
                  />
                  {!isDrawer && badge && (
                    <span
                      aria-hidden="true"
                      className={`hidden md:block lg:hidden absolute -top-1 -right-1 w-2 h-2 rounded-full ${badge.dotCls}`}
                    />
                  )}
                </span>

                <span
                  className={`text-[14px] truncate leading-none ${
                    isDrawer ? 'inline' : 'md:hidden lg:inline'
                  }`}
                >
                  {item.label}
                </span>

                {badge && badge.count !== null && (
                  <span
                    aria-label={badge.aria}
                    className={`${
                      isDrawer ? 'inline-flex' : 'hidden lg:inline-flex'
                    } ml-auto text-[11px] font-bold px-1.5 py-0.5 rounded-full tabular-nums ${
                      badge.cls
                    }`}
                  >
                    {badge.count}
                  </span>
                )}

                {badge && badge.count === null && (
                  <span
                    aria-label={badge.aria}
                    className={`${
                      isDrawer ? 'inline-block' : 'hidden lg:inline-block'
                    } ml-auto w-1.5 h-1.5 rounded-full bg-[#3D580B]`}
                  />
                )}

                {!isDrawer && (
                  <span className="hidden md:inline lg:hidden sr-only">
                    {item.label}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    ));

  return (
    <div className="flex-1 flex flex-col w-full h-screen overflow-hidden">
      {/* 56px Top Bar */}
      <header className="h-[56px] bg-[#FFFFFF] border-b border-[#DEDFD8] px-4 flex items-center justify-between z-20 shrink-0 select-none no-print">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            className="md:hidden w-11 h-11 -ml-2 rounded-lg text-[#282824] hover:bg-[#F7F6F3] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B]"
            aria-label="Open navigation menu"
          >
            <HamburgerIcon className="w-5 h-5 text-[#282824]" />
          </button>

          <button
            type="button"
            onClick={() => handleNavClick('register')}
            aria-label={`${restaurantName}, go to Register`}
            className="flex flex-col text-left rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B] focus-visible:ring-offset-2"
          >
            <span className="font-semibold text-[17px] leading-tight text-[#282824] tracking-tight font-serif">
              {restaurantName}
            </span>
            <span className="text-[11px] leading-none text-[#63635D]">
              Shakes, Coffee &amp; More
            </span>
          </button>
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => handleNavClick('shifts')}
            title="Manage cash drawer shift"
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#F7F6F3] border border-[#DEDFD8] text-[12px] hover:bg-[#ecebe6] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B]"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                currentShift && currentShift.status === 'open'
                  ? 'bg-[#256044]'
                  : 'bg-[#AD3030]'
              }`}
            />
            <span className="font-medium text-[#282824]">
              {currentShift && currentShift.status === 'open' ? 'Shift Open' : 'Shift Closed'}
            </span>
          </button>

          <div className="hidden lg:flex items-center gap-2 text-[12px] text-[#63635D] tabular-nums">
            <span>{formatClock(now)}</span>
            <span>·</span>
            <span>{currentDateFormatted}</span>
          </div>

          {onOpenUpdates && (
            <button
              type="button"
              onClick={onOpenUpdates}
              title="Check GitHub Releases for signed Zuno Star Cafe POS app, menu, and photo updates"
              className="h-[44px] px-3 rounded-md bg-[#F7F6F3] border border-[#DEDFD8] text-[#282824] text-[13px] font-medium flex items-center gap-2 hover:bg-[#ecebe6] transition-colors relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B]"
            >
              {isUpdating ? (
                <RefreshCw className="w-4 h-4 text-[#3D580B] animate-spin" />
              ) : (
                <Download className="w-4 h-4 text-[#3D580B]" />
              )}
              <span className="hidden sm:inline">Updates</span>
              {hasUpdateAvailable && (
                <span
                  aria-label="Update available"
                  className="w-2 h-2 rounded-full bg-[#3D580B]"
                />
              )}
            </button>
          )}

          {/* Operator Selector Dropdown */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOperatorDropdownOpen(!operatorDropdownOpen)}
              className="h-[44px] px-2.5 rounded-md bg-[#F7F6F3] border border-[#DEDFD8] text-[#282824] text-[13px] font-medium flex items-center gap-2 hover:bg-[#ecebe6] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B]"
              aria-expanded={operatorDropdownOpen}
              aria-haspopup="true"
            >
              <span className="w-6 h-6 rounded-full bg-[#3D580B] text-white text-[11px] font-bold flex items-center justify-center">
                {activeOperator.initials}
              </span>
              <span className="hidden sm:inline">{activeOperator.name}</span>
              <ChevronDown className="w-4 h-4 text-[#63635D]" />
            </button>

            {operatorDropdownOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setOperatorDropdownOpen(false)}
                />
                <div
                  className="absolute right-0 mt-1.5 w-52 bg-white rounded-lg border border-[#DEDFD8] py-1 z-40"
                  style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
                >
                  <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#63635D] border-b border-[#DEDFD8]">
                    Switch Operator
                  </div>
                  {operators
                    .filter((o) => o.active)
                    .map((op) => (
                      <button
                        key={op.id}
                        type="button"
                        onClick={() => {
                          onSelectOperator(op.id);
                          setOperatorDropdownOpen(false);
                        }}
                        className={`w-full min-h-[44px] px-3 py-2 text-left text-[13px] flex items-center gap-2.5 hover:bg-[#F7F6F3] ${
                          op.id === activeOperator.id
                            ? 'bg-[#EDF3E4]/60 text-[#3D580B] font-semibold'
                            : 'text-[#282824]'
                        }`}
                      >
                        <span className="w-6 h-6 rounded-full bg-[#282824] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                          {op.initials}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate">{op.name}</div>
                          <div className="text-[11px] text-[#63635D] capitalize">{op.role}</div>
                        </div>
                      </button>
                    ))}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Desktop & Tablet Sidebar */}
        <aside className="hidden md:flex flex-col md:w-[72px] lg:w-[200px] bg-[#FFFFFF] border-r border-[#DEDFD8] py-2 px-2 shrink-0 overflow-y-auto no-print">
          <nav className="flex-1 flex flex-col" aria-label="Main navigation">
            {renderNavItems(false)}
          </nav>
        </aside>

        {/* Main View Container */}
        <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#F7F6F3]">
          {children}
        </main>
      </div>

      {/* Mobile Drawer */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden no-print flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div
            className="relative w-[260px] bg-[#FFFFFF] h-full flex flex-col z-50 p-3 overflow-y-auto"
            style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.14)' }}
          >
            <div className="flex items-center justify-between pb-3 mb-1 border-b border-[#DEDFD8]">
              <span className="font-semibold text-[18px] text-[#282824] font-serif">
                {restaurantName}
              </span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="w-11 h-11 rounded-lg text-[#63635D] hover:bg-[#F7F6F3] flex items-center justify-center"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 flex flex-col" aria-label="Mobile navigation">
              {renderNavItems(true)}
            </nav>
          </div>
        </div>
      )}
    </div>
  );
}
