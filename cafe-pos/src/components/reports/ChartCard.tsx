import React, { useId, useState } from 'react';
import { ChartColumn, Table2 } from 'lucide-react';

interface ChartCardProps {
  title: string;
  summary: string;
  isEmpty?: boolean;
  emptyHeightClass?: string;
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
  tableContent: React.ReactNode;
  footerContent?: React.ReactNode;
  className?: string;
}

export function ChartCard({
  title,
  summary,
  isEmpty = false,
  emptyHeightClass = 'h-[240px]',
  headerExtra,
  children,
  tableContent,
  footerContent,
  className = '',
}: ChartCardProps) {
  const [showTable, setShowTable] = useState(false);
  const contentId = useId();

  return (
    <section className={`bg-white border border-[#DEDFD8] rounded-[12px] p-5 flex flex-col ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-sans font-semibold text-[17px] text-[#282824]">{title}</h2>
          <p className="mt-0.5 text-[13px] text-[#63635D]">{summary}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {headerExtra}
          {!isEmpty && (
            <button
              type="button"
              aria-pressed={showTable}
              aria-controls={contentId}
              onClick={() => setShowTable((v) => !v)}
              className="h-11 px-3 rounded-lg border border-[#DEDFD8] bg-white text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3] flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3D580B]"
            >
              {showTable ? (
                <>
                  <ChartColumn className="w-4 h-4" />
                  <span>Show chart</span>
                </>
              ) : (
                <>
                  <Table2 className="w-4 h-4" />
                  <span>Show table</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      <div id={contentId} className="mt-4 flex-1 flex flex-col">
        {isEmpty ? (
          <div className={`${emptyHeightClass} flex items-center justify-center text-[13px] text-[#63635D]`}>
            No closed checks in this range.
          </div>
        ) : showTable ? (
          <div className="overflow-x-auto">{tableContent}</div>
        ) : (
          <div className="flex-1 flex flex-col">
            {children}
            {footerContent && <div className="mt-4">{footerContent}</div>}
          </div>
        )}
      </div>
    </section>
  );
}
