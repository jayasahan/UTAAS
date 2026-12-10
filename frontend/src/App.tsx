import { lazy, Suspense } from 'react';
import { Outlet, Route, Routes } from 'react-router-dom';
import { AuthGuard } from './auth/AuthGuard';
import { SignInPage } from './pages/SignInPage';
import { AppLayout } from './components/layout/AppLayout';
import { NotFoundPage } from './pages/NotFoundPage';
import { OfficerPortalLayout } from './features/officer-queue/OfficerPortalLayout';
import { AdminPortalLayout } from './features/admin/AdminPortalLayout';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((module) => ({
    default: module.DashboardPage,
  })),
);
const ApplicationsPage = lazy(() =>
  import('./pages/ApplicationsPage').then((module) => ({
    default: module.ApplicationsPage,
  })),
);
const NewRequestPage = lazy(() =>
  import('./pages/NewRequestPage').then((module) => ({
    default: module.NewRequestPage,
  })),
);
const RequestDetailPage = lazy(() =>
  import('./pages/RequestDetailPage').then((module) => ({
    default: module.RequestDetailPage,
  })),
);
const PaperMarkingClaimPage = lazy(() =>
  import('./features/paper-marking/PaperMarkingClaimPage').then((module) => ({
    default: module.PaperMarkingClaimPage,
  })),
);
const GeneralReimbursementClaimPage = lazy(() =>
  import('./features/general-reimbursement/GeneralReimbursementClaimPage').then(
    (module) => ({
      default: module.GeneralReimbursementClaimPage,
    }),
  ),
);
const ExaminationDutyClaimPage = lazy(() =>
  import('./features/examination-duty/ExaminationDutyClaimPage').then(
    (module) => ({
      default: module.ExaminationDutyClaimPage,
    }),
  ),
);

const OfficerDashboardPage = lazy(() =>
  import('./features/officer-dashboard/OfficerDashboardPage').then(
    (module) => ({
      default: module.OfficerDashboardPage,
    }),
  ),
);
const OfficerQueuePage = lazy(() =>
  import('./features/officer-queue/OfficerQueuePage').then((module) => ({
    default: module.OfficerQueuePage,
  })),
);
const OfficerClaimReviewPage = lazy(() =>
  import('./features/officer-review/OfficerClaimReviewPage').then((module) => ({
    default: module.OfficerClaimReviewPage,
  })),
);
const OfficerReviewHistoryPage = lazy(() =>
  import('./features/officer-history/OfficerReviewHistoryPage').then(
    (module) => ({
      default: module.OfficerReviewHistoryPage,
    }),
  ),
);

const AdminDashboardPage = lazy(() =>
  import('./features/admin/AdminDashboardPage').then((module) => ({
    default: module.AdminDashboardPage,
  })),
);
const AdminUsersPage = lazy(() =>
  import('./features/admin/AdminUsersPage').then((module) => ({
    default: module.AdminUsersPage,
  })),
);
const AdminDepartmentsPage = lazy(() =>
  import('./features/admin/AdminDepartmentsPage').then((module) => ({
    default: module.AdminDepartmentsPage,
  })),
);
const AdminModulesPage = lazy(() =>
  import('./features/admin/AdminModulesPage').then((module) => ({
    default: module.AdminModulesPage,
  })),
);
const AdminWorkflowsPage = lazy(() =>
  import('./features/admin/AdminWorkflowsPage').then((module) => ({
    default: module.AdminWorkflowsPage,
  })),
);
const AdminAuditPage = lazy(() =>
  import('./features/admin/AdminAuditPage').then((module) => ({
    default: module.AdminAuditPage,
  })),
);

const DevDesignSystemPage = import.meta.env.DEV
  ? lazy(() =>
      import('./pages/DesignSystemPage').then((module) => ({
        default: module.DesignSystemPage,
      })),
    )
  : null;
const DevOfficerClaimReviewPreview = import.meta.env.DEV
  ? lazy(() => import('./features/officer-review/DevOfficerClaimReviewPreview'))
  : null;
const DevOfficerReviewHistoryPreview = import.meta.env.DEV
  ? lazy(() =>
      import('./features/officer-history/DevOfficerReviewHistoryPreview').then(
        (module) => ({ default: module.DevOfficerReviewHistoryPreview }),
      ),
    )
  : null;

export default function App() {
  return (
    <Routes>
      <Route path="login" element={<SignInPage />} />
      <Route
        element={
          <AuthGuard allowedRoles={['LECTURER']}>
            <AppLayout />
          </AuthGuard>
        }
      >
        <Route
          element={
            <Suspense fallback={<p role="status">Loading page…</p>}>
              <Outlet />
            </Suspense>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="requests" element={<ApplicationsPage />} />
          <Route path="requests/new" element={<NewRequestPage />} />
          <Route
            path="requests/new/paper-marking"
            element={<PaperMarkingClaimPage />}
          />
          <Route
            path="requests/new/general-reimbursement"
            element={<GeneralReimbursementClaimPage />}
          />
          <Route
            path="requests/new/examination-duty"
            element={<ExaminationDutyClaimPage />}
          />
          <Route path="requests/:requestId" element={<RequestDetailPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
      <Route
        element={
          <AuthGuard allowedRoles={['ADMIN']}>
            <AdminPortalLayout />
          </AuthGuard>
        }
      >
        <Route
          element={
            <Suspense fallback={<p role="status">Loading administration…</p>}>
              <Outlet />
            </Suspense>
          }
        >
          <Route path="admin" element={<AdminDashboardPage />} />
          <Route path="admin/users" element={<AdminUsersPage />} />
          <Route path="admin/departments" element={<AdminDepartmentsPage />} />
          <Route path="admin/modules" element={<AdminModulesPage />} />
          <Route path="admin/workflows" element={<AdminWorkflowsPage />} />
          <Route path="admin/audit" element={<AdminAuditPage />} />
        </Route>
      </Route>
      <Route
        element={
          <AuthGuard
            allowedRoles={[
              'HOD',
              'DEAN',
              'EXAMINATION_OFFICER',
              'FINANCIAL_OFFICER',
              'ASSISTANT_BURSAR',
              'ADMIN',
            ]}
          >
            <OfficerPortalLayout />
          </AuthGuard>
        }
      >
        <Route
          element={
            <Suspense fallback={<p role="status">Loading officer portal…</p>}>
              <Outlet />
            </Suspense>
          }
        >
          <Route path="officer" element={<OfficerDashboardPage />} />
          <Route path="officer/queue" element={<OfficerQueuePage />} />
          <Route
            path="officer/queue/:requestId"
            element={<OfficerClaimReviewPage />}
          />
          <Route
            path="officer/review-history"
            element={<OfficerReviewHistoryPage />}
          />
        </Route>
      </Route>
      {import.meta.env.DEV && DevDesignSystemPage && (
        <Route element={<AppLayout />}>
          <Route
            path="design-system"
            element={
              <Suspense fallback={<p role="status">Loading design system…</p>}>
                <DevDesignSystemPage />
              </Suspense>
            }
          />
        </Route>
      )}
      {import.meta.env.DEV && (
        <Route
          element={
            <AppLayout
              variant="officer"
              workspaceLabel="Officer portal"
              items={[
                {
                  to: '/design-system/officer',
                  label: 'Component examples',
                  end: true,
                },
                {
                  to: '/design-system/officer/claim-review',
                  label: 'Claim review preview',
                  end: true,
                },
                {
                  to: '/design-system/officer/review-history',
                  label: 'Review history preview',
                  end: true,
                },
              ]}
            />
          }
        >
          {DevDesignSystemPage && (
            <Route
              path="design-system/officer"
              element={
                <Suspense
                  fallback={<p role="status">Loading design system…</p>}
                >
                  <DevDesignSystemPage />
                </Suspense>
              }
            />
          )}
          {DevOfficerClaimReviewPreview && (
            <Route
              path="design-system/officer/claim-review"
              element={
                <Suspense fallback={<p role="status">Loading preview…</p>}>
                  <DevOfficerClaimReviewPreview />
                </Suspense>
              }
            />
          )}
          {DevOfficerReviewHistoryPreview && (
            <Route
              path="design-system/officer/review-history"
              element={
                <Suspense fallback={<p role="status">Loading preview…</p>}>
                  <DevOfficerReviewHistoryPreview />
                </Suspense>
              }
            />
          )}
        </Route>
      )}
    </Routes>
  );
}
