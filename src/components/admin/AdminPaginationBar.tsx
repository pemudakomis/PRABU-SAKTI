export function AdminPaginationBar({
  totalItems,
  pageSize = 20,
  currentPage,
  onPageChange,
}: {
  totalItems: number;
  pageSize?: number;
  currentPage: number;
  onPageChange: (page: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;

  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  return (
    <div className="px-4 py-3 border-t border-slate-200 bg-[#F4F5F7] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#475569]">
      <span className="font-mono-tabular">
        Menampilkan {start}–{end} dari {totalItems} data
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          className="px-3 py-1.5 border border-slate-300 bg-white rounded text-[#081B3A] font-semibold hover:bg-slate-50 disabled:opacity-50"
        >
          Sebelumnya
        </button>
        <span className="font-mono-tabular px-1">
          Hal {safePage}/{totalPages}
        </span>
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          className="px-3 py-1.5 border border-slate-300 bg-white rounded text-[#081B3A] font-semibold hover:bg-slate-50 disabled:opacity-50"
        >
          Berikutnya
        </button>
      </div>
    </div>
  );
}
