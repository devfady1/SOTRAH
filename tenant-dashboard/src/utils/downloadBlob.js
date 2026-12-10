import apiClient from '../api/client';

/**
 * تحميل ملفات Excel (.xlsx) و PDF (.pdf) مباشرة عبر Axios Blob مع التوكن
 */
export async function downloadReportFile(endpoint, params = {}, filename = 'report.xlsx') {
  const res = await apiClient.get(endpoint, {
    params,
    responseType: 'blob',
  });
  const blobUrl = window.URL.createObjectURL(new Blob([res.data]));
  const link = document.createElement('a');
  link.href = blobUrl;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);
}
