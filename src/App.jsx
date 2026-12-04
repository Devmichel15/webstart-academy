import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ThemeProvider } from "./context/ThemeContext";
import { AuthProvider } from "./contexts/AuthContext.jsx";
import { ToastProvider } from "./contexts/ToastContext.jsx";
import { ProgressProvider } from "./contexts/ProgressContext.jsx";
import { InstallProvider } from "./contexts/InstallContext.jsx";
import { NotificationProvider } from "./contexts/NotificationContext.jsx";
import { ProtectedRoute } from "./components/auth/ProtectedRoute.jsx";
import { LearningProfileGuard } from "./components/auth/LearningProfileGuard.jsx";
import { AdminRoute } from "./components/auth/AdminRoute.jsx";
import { ToastContainer } from "./components/ui/Toast.jsx";
import { HomeGate } from "./pages/PublicHome.jsx";
import { AppLayout } from "./components/layout/AppLayout";
import AssessmentPage from "./pages/AssessmentPage";
import Journey from "./pages/Journey";
import Courses from "./pages/Courses";
import CourseDetail from "./pages/CourseDetail";
import CourseCompletion from "./pages/CourseCompletion";
import ModuleDetail from "./pages/ModuleDetail";
import ModuleQuiz from "./pages/ModuleQuiz";
import ModuleMiniProject from "./pages/ModuleMiniProject";
import Lesson from "./pages/Lesson";
import VideoLesson from "./pages/VideoLesson";
import Profile from "./pages/Profile";
import EditProfile from "./pages/EditProfile";
import Login from "./pages/Login";
import Register from "./pages/Register";
import ForgotPassword from "./pages/ForgotPassword";
import Onboarding from "./pages/Onboarding";
import EmailPreferences from "./pages/EmailPreferences";
import AdminLayout from "./pages/admin/AdminLayout";
import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminUsers from "./pages/admin/AdminUsers";
import AdminAnalytics from "./pages/admin/AdminAnalytics";
import AdminReports from "./pages/admin/AdminReports";
import { InstallPrompt } from "./components/pwa/InstallPrompt.jsx";
import { InstallWelcomeModal } from "./components/pwa/InstallWelcomeModal.jsx";
import { AppInstallTracker } from "./components/pwa/AppInstallTracker.jsx";
import { PushOnboarding } from "./components/notifications/PushOnboarding.jsx";
import InstallApp from "./pages/InstallApp.jsx";
import Ranking from "./pages/Ranking.jsx";
import CommunityPage from "./pages/community/CommunityPage.jsx";
import PublicProfile from "./pages/PublicProfile.jsx";

function LegacyTrailRedirect() {
  const { pathname, search } = useLocation();
  const target = pathname.replace(/^\/trilhas(?=\/|$)/, "/cursos") || "/cursos";
  return <Navigate to={`${target}${search}`} replace />;
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <ProgressProvider>
            <InstallProvider>
              <AppInstallTracker />
              <NotificationProvider>
                <BrowserRouter>
                  <ToastContainer />
                  <InstallPrompt />
                  <InstallWelcomeModal />
                  <PushOnboarding />
                  <Routes>
                  <Route
                    path="/onboarding"
                    element={
                      <ProtectedRoute>
                        <Onboarding />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="/login" element={<Login />} />
                  <Route path="/registro" element={<Register />} />
                  <Route path="/recuperar-senha" element={<ForgotPassword />} />
                  <Route path="/email-preferences" element={<EmailPreferences />} />

                  <Route path="/u/:username" element={<PublicProfile />} />

                  {/* Fullscreen Protected Route (No AppLayout / No Sidebar / 100% Viewport) */}
                  <Route
                    element={
                      <ProtectedRoute>
                        <LearningProfileGuard />
                      </ProtectedRoute>
                    }
                  >
                    <Route
                      path="avaliacao-perfil"
                      element={<AssessmentPage />}
                    />
                  </Route>

                  {/* Home pública: visitantes veem a landing em "/", autenticados vão para a área interna */}
                  <Route element={<HomeGate />}>
                    <Route
                      element={
                        <ProtectedRoute>
                          <AppLayout />
                        </ProtectedRoute>
                      }
                    >
                      <Route element={<LearningProfileGuard />}>
                        <Route path="instalar-app" element={<InstallApp />} />
                        <Route path="ranking" element={<Ranking />} />
                        <Route path="feed" element={<Navigate to="/" replace />} />
                        <Route index element={<CommunityPage />} />
                        <Route path="ofensiva" element={<Journey />} />
                        <Route path="cursos" element={<Courses />} />
                        <Route path="cursos/:courseId" element={<CourseDetail />} />
                        <Route path="cursos/:courseId/conclusao" element={<CourseCompletion />} />
                        <Route path="cursos/:courseId/modulo/:moduleId" element={<ModuleDetail />} />
                        <Route path="cursos/:courseId/modulo/:moduleId/quiz" element={<ModuleQuiz />} />
                        <Route path="cursos/:courseId/modulo/:moduleId/mini-projeto" element={<ModuleMiniProject />} />
                        <Route path="aula/:lessonId" element={<Lesson />} />
                        <Route path="video-aula/:lessonId" element={<VideoLesson />} />
                        <Route path="trilhas" element={<Navigate to="/cursos" replace />} />
                        <Route path="trilhas/*" element={<LegacyTrailRedirect />} />
                        <Route path="laboratorio" element={<Navigate to="/ofensiva" replace />} />
                        <Route path="cursos/:courseId/modulo/:moduleId/lab" element={<Navigate to="/ofensiva" replace />} />
                        <Route path="chat" element={<Navigate to="/ofensiva" replace />} />
                        <Route path="primeiros-passos" element={<Navigate to="/ofensiva" replace />} />
                        <Route path="materiais" element={<Navigate to="/" replace />} />
                        <Route path="perfil" element={<Profile />} />
                        <Route path="editar-perfil" element={<EditProfile />} />
                      </Route>
                    </Route>
                  </Route>

                  <Route
                    element={
                      <AdminRoute>
                        <AdminLayout />
                      </AdminRoute>
                    }
                  >
                    <Route path="admin" element={<AdminDashboard />} />
                    <Route path="admin/users" element={<AdminUsers />} />
                    <Route path="admin/analytics" element={<AdminAnalytics />} />
                    <Route path="admin/denuncias" element={<AdminReports />} />
                  </Route>

                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </BrowserRouter>
            </NotificationProvider>
          </InstallProvider>
          </ProgressProvider>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
