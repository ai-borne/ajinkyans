-- The door asks for a school number and a pass-out year. Joining year can be added later.

alter table profiles alter column joining_year drop not null;

alter table profiles drop constraint profiles_years_order;
alter table profiles add constraint profiles_years_order
  check (joining_year is null or joining_year <= passout_year);

alter table profiles drop constraint profiles_years_floor;
alter table profiles add constraint profiles_years_floor
  check (
    (joining_year is null or joining_year between 1961 and 2100)
    and passout_year between 1961 and 2100
  );
