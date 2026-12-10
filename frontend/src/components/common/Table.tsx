import {
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
  type RefObject,
} from 'react';

export function Table({
  caption,
  children,
  variant = 'claim',
  scrollRef,
  ...props
}: Omit<ComponentProps<'table'>, 'className'> & {
  caption: string;
  children: ReactNode;
  variant?: 'claim' | 'officer';
  scrollRef?: RefObject<HTMLDivElement | null>;
}) {
  const topScrollRef = useRef<HTMLDivElement>(null);
  const internalScrollRef = useRef<HTMLDivElement>(null);
  const syncingRef = useRef<'top' | 'main' | null>(null);
  const [scrollMetrics, setScrollMetrics] = useState({
    scrollWidth: 0,
    hasOverflow: false,
  });

  function assignMainRef(node: HTMLDivElement | null) {
    internalScrollRef.current = node;
    if (scrollRef) {
      scrollRef.current = node;
    }
  }

  useEffect(() => {
    const main = internalScrollRef.current;
    if (!main) return;

    function measure() {
      const el = internalScrollRef.current;
      if (!el) return;
      const nextWidth = el.scrollWidth;
      const nextOverflow = el.scrollWidth > el.clientWidth + 1;
      setScrollMetrics((prev) =>
        prev.scrollWidth === nextWidth && prev.hasOverflow === nextOverflow
          ? prev
          : { scrollWidth: nextWidth, hasOverflow: nextOverflow },
      );
    }

    measure();

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(main);
      const tableEl = main.querySelector('table');
      if (tableEl) observer.observe(tableEl);
    }

    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [children]);

  function handleTopScroll() {
    if (syncingRef.current === 'main') return;
    const top = topScrollRef.current;
    const main = internalScrollRef.current;
    if (!top || !main) return;
    syncingRef.current = 'top';
    main.scrollLeft = top.scrollLeft;
    requestAnimationFrame(() => {
      syncingRef.current = null;
    });
  }

  function handleMainScroll() {
    if (syncingRef.current === 'top') return;
    const top = topScrollRef.current;
    const main = internalScrollRef.current;
    if (!top || !main) return;
    syncingRef.current = 'main';
    top.scrollLeft = main.scrollLeft;
    requestAnimationFrame(() => {
      syncingRef.current = null;
    });
  }

  return (
    <div className="space-y-1">
      <div
        ref={topScrollRef}
        aria-hidden="true"
        onScroll={handleTopScroll}
        className={
          scrollMetrics.hasOverflow
            ? 'max-w-full overflow-x-auto overflow-y-hidden rounded-t-control border border-b-0 border-slate-200 bg-slate-50'
            : 'hidden'
        }
      >
        <div
          style={{ width: `${scrollMetrics.scrollWidth}px`, height: '1px' }}
        />
      </div>
      <div
        ref={assignMainRef}
        role="region"
        aria-label={caption}
        tabIndex={0}
        onScroll={handleMainScroll}
        className="max-h-[65vh] max-w-full overflow-auto rounded-control border border-slate-200"
      >
        <table
          {...props}
          data-variant={variant}
          className="ds-table w-full border-collapse bg-surface text-left text-sm"
        >
          <caption className="sr-only">{caption}</caption>
          {children}
        </table>
      </div>
    </div>
  );
}
export function TableHead({ className = '', ...props }: ComponentProps<'th'>) {
  return (
    <th
      scope="col"
      {...props}
      className={`border-b border-border px-4 py-3 font-semibold text-brand ${className}`}
    />
  );
}
export function TableCell({ className = '', ...props }: ComponentProps<'td'>) {
  return (
    <td
      {...props}
      className={`border-b border-slate-100 px-4 py-4 align-top ${className}`}
    />
  );
}
