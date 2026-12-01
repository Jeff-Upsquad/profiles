import Skeleton from '@/components/ui/Skeleton';
import ThreadsProfileShell from './ThreadsProfileShell';

export default function ThreadsProfileSkeleton() {
  return (
    <ThreadsProfileShell
      variant="threads"
      topBar={
        <div className="mt-2 flex items-center justify-between px-4 py-3 sm:px-6">
          <Skeleton variant="circle" width="36px" height="36px" />
          <Skeleton width="120px" height="17px" />
          <Skeleton variant="circle" width="36px" height="36px" />
        </div>
      }
    >
      <div className="overflow-hidden border-b border-[#f0f0f0] bg-white sm:rounded-[16px] sm:border sm:border-[#ebebeb]">
        <div className="px-5 pt-6 sm:px-7 sm:pt-7">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1 space-y-2 pt-1">
              <Skeleton width="180px" height="28px" />
              <Skeleton width="100px" height="15px" />
            </div>
            <Skeleton variant="circle" width="84px" height="84px" />
          </div>

          <div className="mt-4 space-y-1.5">
            <Skeleton width="100%" height="14px" />
            <Skeleton width="92%" height="14px" />
            <Skeleton width="70%" height="14px" />
          </div>

          <div className="mt-4 flex gap-2">
            {[70, 84, 96, 90].map((w, i) => (
              <Skeleton key={i} width={`${w}px`} height="30px" className="!rounded-full" />
            ))}
          </div>

          <div className="mt-4">
            <Skeleton width="220px" height="15px" />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2">
            <Skeleton height="40px" className="!rounded-[10px]" />
            <Skeleton height="40px" className="!rounded-[10px]" />
          </div>
        </div>

        <div className="mt-5 flex border-t border-[#f0f0f0] px-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="flex flex-1 justify-center py-4">
              <Skeleton width="56px" height="14px" />
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3">
        {[1, 2].map((i) => (
          <div key={i} className="border-b border-[#f0f0f0] px-5 py-4 sm:px-7 sm:py-5">
            <div className="flex items-start gap-3">
              <Skeleton variant="circle" width="36px" height="36px" />
              <div className="flex-1 space-y-2">
                <Skeleton width="140px" height="14px" />
                <Skeleton width="100%" height="14px" />
                <Skeleton width="80%" height="14px" />
                <div className="mt-2 aspect-[4/3] w-full sm:rounded-[12px]">
                  <Skeleton width="100%" height="100%" className="!rounded-[12px]" />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </ThreadsProfileShell>
  );
}
