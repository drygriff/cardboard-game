export function download(name, data) {
  const link = document.createElement('a')
  link.download = (name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim() || 'BoardSlop') + '.json'
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
