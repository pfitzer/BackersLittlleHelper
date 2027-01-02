/**
 * Returns the Star Citizen LIVE directory for a configured installation directory.
 *
 * Users configure different levels: the install root (".../Roberts Space Industries"),
 * ".../StarCitizen" or already ".../StarCitizen/LIVE". Only append what is missing so the
 * path segments are never duplicated.
 */
export function resolveLiveDirectory(installationDirectory) {
  if (!installationDirectory) return ''

  const base = installationDirectory.replace(/[\\/]+$/, '')

  if (/[\\/]StarCitizen[\\/]LIVE$/i.test(base)) return base
  if (/[\\/]StarCitizen$/i.test(base)) return `${base}\\LIVE`
  return `${base}\\StarCitizen\\LIVE`
}
