import { HashRouter, Route, Routes } from 'react-router'
import { PageHeader, RouteLink } from '../components/Ui'
import { FeaturePage, features } from '../pages/FeaturePage'
import { HomePage } from '../pages/HomePage'
import { SettingsPage } from '../pages/SettingsPage'
import { MetronomePage } from '../pages/MetronomePage'
import { useMetronomeSettings } from '../metronome/useMetronomeSettings'
import { AppShell } from './AppShell'
import { featurePages, home, settingsPage } from './routes'
import { useThemeSettings } from './useThemeSettings'
import { useHelpMode } from './useHelpMode'
import { useTunerSettings } from '../tuner/useTunerSettings'
import { TunerPage } from '../pages/TunerPage'

export function App() {
  const settings = useThemeSettings()
  const metronome = useMetronomeSettings()
  const helpMode = useHelpMode()
  const tuner = useTunerSettings()

  return (
    <HashRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          {featurePages.map(({ path, label }) => (
            <Route key={path} path={path} element={<FeaturePage label={label} feature={features[path]} />} />
          ))}
          <Route path={settingsPage.path} element={<SettingsPage settings={settings} helpMode={helpMode} tuner={tuner} />} />
          <Route path="/tools/metronome" element={<MetronomePage preferences={metronome} helpMode={helpMode} />} />
          <Route path="/tools/tuner" element={<TunerPage preferences={tuner} helpMode={helpMode} />} />
          <Route path="*" element={
            <>
              <PageHeader title="ページが見つかりません" description="指定された画面はありません。" />
              <RouteLink to={home.path}>ホームを開く</RouteLink>
            </>
          } />
        </Route>
      </Routes>
    </HashRouter>
  )
}
