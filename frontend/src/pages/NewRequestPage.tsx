import { Link, useLocation } from 'react-router-dom';
import { Card } from '../components/common/Card';
import { PaperMarkingClaimPage } from '../features/paper-marking/PaperMarkingClaimPage';
import { CLAIM_CATEGORY_OPTIONS } from '../features/requests/requestTypes';

export function NewRequestPage() {
  const location = useLocation();
  const search = new URLSearchParams(location.search);

  // Preserve legacy paper-marking draft & correction links pointing to /requests/new?draftId=... or ?correctionId=...
  if (search.has('draftId') || search.has('correctionId')) {
    return <PaperMarkingClaimPage />;
  }

  return (
    <section aria-labelledby="new-application-title" className="space-y-8">
      <header className="space-y-2">
        <h1
          id="new-application-title"
          className="text-display font-bold text-brand"
        >
          Create a new application
        </h1>
        <p className="text-base text-muted">
          Choose the official payment or reimbursement category
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-3">
        {CLAIM_CATEGORY_OPTIONS.map((category) => (
          <Card
            key={category.kind}
            className="flex min-h-64 flex-col justify-between gap-6 p-6"
          >
            <div className="space-y-3">
              <h2 className="text-xl font-bold text-brand">{category.title}</h2>
              <p className="text-sm leading-relaxed text-muted">
                {category.description}
              </p>
            </div>
            <div>
              <Link
                to={category.to}
                aria-label={`Start application for ${category.title}`}
                className="inline-flex min-h-11 min-w-44 items-center justify-center rounded-control bg-action px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
              >
                Start application
              </Link>
            </div>
          </Card>
        ))}
      </div>
    </section>
  );
}
