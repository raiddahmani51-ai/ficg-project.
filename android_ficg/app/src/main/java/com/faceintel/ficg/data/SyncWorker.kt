package com.faceintel.ficg.data

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

class SyncWorker : JobService() {
    private var job: Job? = null

    override fun onStartJob(params: JobParameters?): Boolean {
        job = CoroutineScope(Dispatchers.IO).launch {
            var reschedule = false
            try {
                val store = SecureTokenStore(applicationContext)
                val api = FicgApiClient(store)
                val localDb = FicgLocalDb(applicationContext)
                val localManifest = localDb.readManifest()
                val serverManifest = api.fetchSyncManifest()
                if (localManifest == null || serverManifest.releaseVersion > localManifest.releaseVersion) {
                    val bundle = api.fetchSyncBundle()
                    localDb.writeBundle(bundle.manifest, bundle.games, bundle.news, bundle.codes)
                }
            } catch (_: Exception) {
                reschedule = true
            } finally {
                jobFinished(params, reschedule)
            }
        }
        return true
    }

    override fun onStopJob(params: JobParameters?): Boolean {
        job?.cancel()
        return true
    }

    companion object {
        private const val JOB_ID = 6012

        fun schedule(context: Context) {
            val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler ?: return
            val existing = scheduler.allPendingJobs.any { it.id == JOB_ID }
            if (existing) return

            val component = ComponentName(context, SyncWorker::class.java)
            val info = JobInfo.Builder(JOB_ID, component)
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(24 * 60 * 60 * 1000L)
                .build()
            scheduler.schedule(info)
        }
    }
}
