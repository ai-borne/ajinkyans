-- Vouched alumni may upload without a daily count. The 10 MB and file-type checks stay.

drop trigger if exists photos_quota on photos;
drop function if exists enforce_upload_quota();
