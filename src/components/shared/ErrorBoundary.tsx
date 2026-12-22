import React from 'react';
import { isChunkLoadError } from '../../lib/lazyWithRetry';
import { reportRuntimeError } from '../../lib/observability';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  compact?: boolean;
  resetKey?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isChunkError: boolean;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '', isChunkError: false };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Terjadi kesalahan saat memuat tampilan.',
      isChunkError: isChunkLoadError(error),
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('UI ErrorBoundary caught error:', error, errorInfo);
    reportRuntimeError(error, 'ErrorBoundary', !this.props.compact);
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: '', isChunkError: false });
    }
  }

  private handleHardReload = () => {
    window.location.reload();
  };

  private handleReset = () => {
    this.setState({ hasError: false, message: '', isChunkError: false });
  };

  render() {
    if (this.state.hasError) {
      const containerClass = this.props.compact
        ? 'py-12 px-4 flex items-center justify-center'
        : 'min-h-screen bg-[#F4F5F7] flex items-center justify-center p-6';

      const heading = this.state.isChunkError
        ? 'Pembaruan Aplikasi Tersedia'
        : 'Terjadi Gangguan Memuat Halaman';

      const description = this.state.isChunkError
        ? 'Modul halaman gagal dimuat karena versi aplikasi telah diperbarui atau koneksi terputus sementara. Muat ulang halaman untuk mengambil versi terbaru.'
        : 'Sistem mengalami kendala sementara saat memuat tampilan atau membaca data. Silakan coba lagi atau muat ulang halaman.';

      return (
        <div className={containerClass}>
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-md p-8 text-center">
            <h1 className="font-editorial text-2xl font-bold text-[#081B3A] mb-3">
              {heading}
            </h1>
            <p className="text-sm text-[#64748B] mb-6">{description}</p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={this.handleHardReload}
                className="px-5 py-2.5 bg-[#081B3A] text-white text-sm font-semibold rounded hover:bg-[#0f2b57] transition-colors"
              >
                Muat Ulang Halaman
              </button>
              {!this.state.isChunkError && (
                <button
                  type="button"
                  onClick={this.handleReset}
                  className="px-5 py-2.5 border border-slate-300 text-[#172033] text-sm font-semibold rounded hover:bg-slate-50 transition-colors"
                >
                  Coba Lagi
                </button>
              )}
            </div>
            {this.state.message && (
              <details className="mt-5 text-left border-t border-slate-100 pt-3">
                <summary className="text-xs text-[#64748B] cursor-pointer hover:text-[#081B3A]">
                  Detail Teknis
                </summary>
                <p className="mt-2 text-[11px] font-mono-tabular text-[#B52335] bg-slate-50 border border-slate-200 rounded p-2.5 break-words">
                  {this.state.message}
                </p>
              </details>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
