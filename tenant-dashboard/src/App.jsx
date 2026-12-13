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
import VestsGatewaysPage from './pages/VestsGatewaysPage';
import RequestsTasksPage from './pages/RequestsTasksPage';
import CommsCenterPage from './pages/CommsCenterPage';
import SettingsAuditPage from './pages/SettingsAuditPage';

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
              <Route path="/fleet" element={<VestsGatewaysPage />} />
            </Route>
            <Route element={<ProtectedTenantRoute featureKey="requestsTasks" />}>
              <Route path="/requests-tasks" element={<RequestsTasksPage />} />
            </Route>
            <Route element={<ProtectedTenantRoute featureKey="comms" />}>
              <Route path="/comms" element={<CommsCenterPage />} />
            </Route>
            <Route element={<ProtectedTenantRoute featureKey="settings" />}>
              <Route path="/settings" element={<SettingsAuditPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ErrorBoundary>
  );
}
