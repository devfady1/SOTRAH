import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import ErrorBoundary from './components/common/ErrorBoundary';
import ProtectedTenantRoute from './components/layout/ProtectedTenantRoute';
import TenantLayout from './components/layout/TenantLayout';
import LoginPage from './pages/LoginPage';
import OverviewPage from './pages/OverviewPage';
import OrgStructurePage from './pages/OrgStructurePage';
import WorkforcePage from './pages/WorkforcePage';
import Employee360Page from './pages/Employee360Page';
import ScheduleBuilderPage from './pages/ScheduleBuilderPage';
import AttendancePage from './pages/AttendancePage';
import PayrollClosingPage from './pages/PayrollClosingPage';
import ReportsExportsPage from './pages/ReportsExportsPage';
import LiveSafetyMapPage from './pages/LiveSafetyMapPage';
import TrackPlaceholderPage from './pages/TrackPlaceholderPage';

export default function App() {
  return (
    <ErrorBoundary>
      <Routes>
        <Route path="/login" element={<LoginPage />} />

        {/* Protected Tenant Routes */}
        <Route element={<ProtectedTenantRoute />}>
          <Route element={<TenantLayout />}>
            {/* FE-1 Track (Implemented Live) */}
            <Route element={<ProtectedTenantRoute featureKey="overview" />}>
              <Route path="/" element={<OverviewPage />} />
            </Route>
            <Route element={<ProtectedTenantRoute featureKey="orgStructure" />}>
              <Route path="/org-structure" element={<OrgStructurePage />} />
            </Route>
            <Route element={<ProtectedTenantRoute featureKey="workforce" />}>
              <Route path="/workforce" element={<WorkforcePage />} />
              <Route path="/workforce/:id" element={<Employee360Page />} />
            </Route>

            {/* FE-2 Track (Implemented Live) */}
            <Route element={<ProtectedTenantRoute featureKey="schedules" />}>
              <Route path="/schedules" element={<ScheduleBuilderPage />} />
            </Route>
            <Route element={<ProtectedTenantRoute featureKey="attendance" />}>
              <Route path="/attendance" element={<AttendancePage />} />
            </Route>
            <Route element={<ProtectedTenantRoute featureKey="payroll" />}>
              <Route path="/payroll" element={<PayrollClosingPage />} />
            </Route>
            <Route element={<ProtectedTenantRoute featureKey="reports" />}>
              <Route path="/reports" element={<ReportsExportsPage />} />
            </Route>

            {/* Live Safety Map (Real OpenStreetMap + Satellite + WebSockets) */}
            <Route element={<ProtectedTenantRoute featureKey="liveMap" />}>
              <Route path="/live-map" element={<LiveSafetyMapPage />} />
            </Route>

            {/* FE-3 Track Remaining Routes (See frontend/TENANT_DASHBOARD_FE3_README.md) */}
            <Route element={<ProtectedTenantRoute featureKey="fleet" />}>
              <Route
                path="/fleet"
                element={
                  <TrackPlaceholderPage
                    title="إدارة السترات الذكية والبوابات (Vests & Gateways)"
                    trackName="القسم الثالث (FE-3)"
                    readmeFile="TENANT_DASHBOARD_FE3_README.md"
                    apis={[
                      'GET /api/v1/iot/vests/',
                      'POST /api/v1/iot/vests/{id}/assign-worker/',
                      'POST /api/v1/iot/vests/bind-qr/',
                      'GET /api/v1/iot/gateways/',
                    ]}
                  />
                }
              />
            </Route>
            <Route element={<ProtectedTenantRoute featureKey="requestsTasks" />}>
              <Route
                path="/requests-tasks"
                element={
                  <TrackPlaceholderPage
                    title="الطلبات والمهام (Requests & Tasks Workflow)"
                    trackName="القسم الثالث (FE-3)"
                    readmeFile="TENANT_DASHBOARD_FE3_README.md"
                    apis={[
                      'GET /api/v1/requests/ + supervisor-approve / final-approve / reject',
                      'CRUD /api/v1/tasks/ + PATCH /api/v1/tasks/{id}/progress/',
                    ]}
                  />
                }
              />
            </Route>
            <Route element={<ProtectedTenantRoute featureKey="comms" />}>
              <Route
                path="/comms"
                element={
                  <TrackPlaceholderPage
                    title="البلاغات، التعميمات، وبث الطوارئ (Comms & SOS Broadcast)"
                    trackName="القسم الثالث (FE-3)"
                    readmeFile="TENANT_DASHBOARD_FE3_README.md"
                    apis={[
                      'GET/PATCH /api/v1/comms/notes/',
                      'GET/POST /api/v1/comms/announcements/',
                      'POST /api/v1/iot/emergency-broadcast/',
                      'GET/POST /api/v1/comms/notifications/',
                    ]}
                  />
                }
              />
            </Route>
            <Route element={<ProtectedTenantRoute featureKey="settings" />}>
              <Route
                path="/settings"
                element={
                  <TrackPlaceholderPage
                    title="المديرون، سجل التدقيق، والحدود الحيوية (Settings & Audit)"
                    trackName="القسم الثالث (FE-3)"
                    readmeFile="TENANT_DASHBOARD_FE3_README.md"
                    apis={[
                      'GET/POST/PATCH /api/v1/tenant-admin/managers/',
                      'GET /api/v1/tenant-admin/audit-logs/',
                      'GET/PATCH /api/v1/iot/thresholds/',
                    ]}
                  />
                }
              />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ErrorBoundary>
  );
}
