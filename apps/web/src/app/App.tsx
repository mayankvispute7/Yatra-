import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { JoinInvitePage } from '../features/rooms/JoinInvitePage';
import { LandingPage } from '../features/rooms/LandingPage';
import { RoomPage } from '../features/rooms/RoomPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/join/:token" element={<JoinInvitePage />} />
        <Route path="/room/:roomId" element={<RoomPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
