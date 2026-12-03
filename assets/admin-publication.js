(function () {
  const key = endpoint => 'pending-publication:' + endpoint;
  const saved = endpoint => {
    try { return localStorage.getItem(key(endpoint)); } catch { return null; }
  };
  const keep = (endpoint, id) => {
    try {
      if (id) localStorage.setItem(key(endpoint), id);
      else localStorage.removeItem(key(endpoint));
    } catch { /* the queue keeps the request without local storage */ }
  };
  const labels = {
    uploading: '발행 요청 업로드 중…', queued: '요청이 접수됐습니다. 검증 대기 중…',
    working: '발행 데이터를 검증하고 있습니다…', committed: 'GitHub 반영 완료 · 배포와 검증 확인 중…',
    deployed: '배포 및 검증을 확인했습니다.'
  };

  async function wait(endpoint, id, notify) {
    keep(endpoint, id);
    const clear = () => { if (saved(endpoint) === id) keep(endpoint, null); };
    let missing = 0;
    for (let attempt = 0; attempt < 90; attempt++) {
      let response;
      try {
        response = await fetch('/api/publication-job?id=' + encodeURIComponent(id), { cache: 'no-store' });
      } catch {
        // A connection failure has no bearing on the durable job.
      }
      if (response?.ok) {
        missing = 0;
        const job = await response.json();
        if (job.state === 'failed') {
          clear();
          if (job.failure === 'DELETION_APPROVAL_REQUIRED') {
            const base = job.review?.baseSha ? ' · 기준 SHA ' + job.review.baseSha : '';
            throw new Error('원문은 유지됩니다. 삭제는 저장소 소유자의 별도 승인이 필요합니다. 요청 ' + id + base);
          }
          const commit = job.commit ? ' · GitHub ' + job.commit.slice(0, 12) : '';
          throw new Error('발행 확인이 중단됐습니다. 요청 ' + id + commit + ' · ' + job.failure);
        }
        if (job.state === 'deployed') {
          clear();
          notify(labels.deployed);
          return job.result;
        }
        notify(labels[job.state] || labels.queued);
      } else if (response?.status === 404) {
        if (++missing >= 4) {
          clear();
          throw new Error('저장된 발행 요청을 확인할 수 없습니다.');
        }
      } else if ([401, 403].includes(response?.status)) {
        throw new Error('다시 로그인하면 이 발행 요청을 확인할 수 있습니다.');
      }
      await new Promise(resolve => setTimeout(resolve, 4000));
    }
    throw new Error('발행 요청이 처리 중입니다. 페이지를 다시 열어 진행 상태를 확인할 수 있습니다.');
  }

  window.ADMIN_PUBLICATION = {
    headers(endpoint, headers) {
      const id = saved(endpoint) || crypto.randomUUID();
      keep(endpoint, id);
      headers['x-publication-id'] = id;
    },
    received(endpoint, response) {
      if (response.status !== 202 && response.status < 500) keep(endpoint, null);
    },
    wait,
    resume(endpoint, notify) {
      const id = saved(endpoint);
      if (id) wait(endpoint, id, notify).catch(error => notify(error.message));
    }
  };
})();
