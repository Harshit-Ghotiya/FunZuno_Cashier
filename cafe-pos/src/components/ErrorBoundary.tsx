import React from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  declare readonly props: Readonly<ErrorBoundaryProps>;
  declare setState: (state: Partial<ErrorBoundaryState>) => void;

  public state: ErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error('[Zuno Star Cafe POS ErrorBoundary]', error, errorInfo);
  }

  private handleReload = (): void => {
    try {
      window.location.hash = '#/register';
    } catch {
      // ignore hash update failure
    }
    window.location.reload();
  };

  private handleRecoverView = (): void => {
    try {
      window.location.hash = '#/register';
    } catch {
      // ignore hash update failure
    }
    this.setState({ hasError: false, error: null });
  };

  public render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen w-full bg-[#F7F6F3] text-[#282824] font-sans antialiased flex items-center justify-center p-6">
        <div
          role="alert"
          className="w-full max-w-[480px] bg-[#FFFFFF] border border-[#DEDFD8] rounded-xl p-6 flex flex-col gap-5"
          style={{ boxShadow: '0 8px 24px rgba(35,30,20,0.12)' }}
        >
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-lg bg-[#FDECEC] text-[#AD3030] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-serif font-semibold text-[20px] leading-snug text-[#282824]">
                Unexpected Screen Error
              </h1>
              <p className="text-[13px] text-[#63635D] mt-1 leading-relaxed">
                Your saved orders, menu items, and shift drawer records are safe on this PC. Reload the register to continue billing immediately.
              </p>
            </div>
          </div>

          {this.state.error?.message && (
            <div className="p-3 rounded-lg bg-[#F7F6F3] border border-[#DEDFD8] text-[12px] font-mono text-[#63635D] break-words max-h-32 overflow-y-auto">
              {this.state.error.message}
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2 border-t border-[#DEDFD8]">
            <button
              type="button"
              onClick={this.handleRecoverView}
              className="h-[44px] px-4 rounded-lg border border-[#DEDFD8] bg-[#FFFFFF] text-[13px] font-semibold text-[#282824] hover:bg-[#F7F6F3] transition-colors flex items-center justify-center gap-2"
            >
              <RotateCcw className="w-4 h-4 text-[#63635D]" />
              Return to Register
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="h-[44px] px-5 rounded-lg bg-[#3D580B] text-white text-[14px] font-semibold hover:bg-[#314609] transition-colors flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Reload Zuno Star Cafe POS
            </button>
          </div>
        </div>
      </div>
    );
  }
}
