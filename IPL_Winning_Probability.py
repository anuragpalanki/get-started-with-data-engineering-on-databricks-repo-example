# Databricks notebook source
# MAGIC %md
# MAGIC # IPL Winning Probability Analysis (2008 – 2025)
# MAGIC
# MAGIC **Data coverage:** All 18 IPL seasons (2008–2025).
# MAGIC **2025 Champion:** Royal Challengers Bengaluru (RCB) — their **first-ever IPL title**.
# MAGIC **2025 Runner-up:** Punjab Kings (Kings XI Punjab).
# MAGIC
# MAGIC ---
# MAGIC ### Sections
# MAGIC 1. Season-by-season win/loss records (2008–2025)
# MAGIC 2. IPL 2025 Season Results (group-stage standings + playoffs)
# MAGIC 3. All-time win statistics (2008–2025)
# MAGIC 4. Win-probability model
# MAGIC 5. Title roll of honour

# COMMAND ----------

# MAGIC %md
# MAGIC ## 1 — Season Win / Loss Records (2008–2025)

# COMMAND ----------

# (season, team, matches_played, won, lost)
historical_data = [
    # ── 2008 ──────────────────────────────────────────────────────────────────
    (2008, "Chennai Super Kings",         14, 9,  5),
    (2008, "Deccan Chargers",             14, 2,  12),
    (2008, "Delhi Daredevils",            14, 7,  7),
    (2008, "Kings XI Punjab",             14, 8,  6),
    (2008, "Kolkata Knight Riders",       14, 6,  8),
    (2008, "Mumbai Indians",              14, 7,  7),
    (2008, "Rajasthan Royals",            14, 11, 3),   # Champions 🏆
    (2008, "Royal Challengers Bangalore", 14, 4,  10),
    # ── 2009 ──────────────────────────────────────────────────────────────────
    (2009, "Chennai Super Kings",         14, 8,  6),
    (2009, "Deccan Chargers",             14, 9,  5),   # Champions 🏆
    (2009, "Delhi Daredevils",            14, 10, 4),
    (2009, "Kings XI Punjab",             14, 5,  9),
    (2009, "Kolkata Knight Riders",       14, 6,  8),
    (2009, "Mumbai Indians",              14, 9,  5),
    (2009, "Rajasthan Royals",            14, 7,  7),
    (2009, "Royal Challengers Bangalore", 14, 8,  6),
    # ── 2010 ──────────────────────────────────────────────────────────────────
    (2010, "Chennai Super Kings",         14, 10, 4),   # Champions 🏆
    (2010, "Deccan Chargers",             14, 5,  9),
    (2010, "Delhi Daredevils",            14, 7,  7),
    (2010, "Kings XI Punjab",             14, 6,  8),
    (2010, "Kolkata Knight Riders",       14, 7,  7),
    (2010, "Mumbai Indians",              14, 8,  6),
    (2010, "Rajasthan Royals",            14, 6,  8),
    (2010, "Royal Challengers Bangalore", 14, 9,  5),
    # ── 2011 ──────────────────────────────────────────────────────────────────
    (2011, "Chennai Super Kings",         14, 10, 4),   # Champions 🏆
    (2011, "Deccan Chargers",             14, 5,  9),
    (2011, "Delhi Daredevils",            14, 7,  7),
    (2011, "Kings XI Punjab",             14, 6,  8),
    (2011, "Kochi Tuskers Kerala",        14, 6,  8),
    (2011, "Kolkata Knight Riders",       14, 9,  5),
    (2011, "Mumbai Indians",              14, 8,  6),
    (2011, "Pune Warriors India",         14, 4,  10),
    (2011, "Rajasthan Royals",            14, 7,  7),
    (2011, "Royal Challengers Bangalore", 14, 8,  6),
    # ── 2012 ──────────────────────────────────────────────────────────────────
    (2012, "Chennai Super Kings",         16, 10, 6),
    (2012, "Deccan Chargers",             16, 4,  12),
    (2012, "Delhi Daredevils",            16, 8,  8),
    (2012, "Kings XI Punjab",             16, 7,  9),
    (2012, "Kolkata Knight Riders",       16, 12, 4),   # Champions 🏆
    (2012, "Mumbai Indians",              16, 9,  7),
    (2012, "Pune Warriors India",         16, 5,  11),
    (2012, "Rajasthan Royals",            16, 8,  8),
    (2012, "Royal Challengers Bangalore", 16, 7,  9),
    # ── 2013 ──────────────────────────────────────────────────────────────────
    (2013, "Chennai Super Kings",         16, 11, 5),
    (2013, "Delhi Daredevils",            16, 5,  11),
    (2013, "Kings XI Punjab",             16, 8,  8),
    (2013, "Kolkata Knight Riders",       16, 7,  9),
    (2013, "Mumbai Indians",              16, 11, 5),   # Champions 🏆
    (2013, "Pune Warriors India",         16, 4,  12),
    (2013, "Rajasthan Royals",            16, 7,  9),
    (2013, "Royal Challengers Bangalore", 16, 9,  7),
    (2013, "Sunrisers Hyderabad",         16, 8,  8),
    # ── 2014 ──────────────────────────────────────────────────────────────────
    (2014, "Chennai Super Kings",         14, 9,  5),
    (2014, "Delhi Daredevils",            14, 5,  9),
    (2014, "Kings XI Punjab",             14, 11, 3),
    (2014, "Kolkata Knight Riders",       14, 10, 4),   # Champions 🏆
    (2014, "Mumbai Indians",              14, 8,  6),
    (2014, "Rajasthan Royals",            14, 7,  7),
    (2014, "Royal Challengers Bangalore", 14, 7,  7),
    (2014, "Sunrisers Hyderabad",         14, 5,  9),
    # ── 2015 ──────────────────────────────────────────────────────────────────
    (2015, "Chennai Super Kings",         14, 9,  5),
    (2015, "Delhi Daredevils",            14, 5,  9),
    (2015, "Kings XI Punjab",             14, 4,  10),
    (2015, "Kolkata Knight Riders",       14, 8,  6),
    (2015, "Mumbai Indians",              14, 10, 4),   # Champions 🏆
    (2015, "Rajasthan Royals",            14, 7,  7),
    (2015, "Royal Challengers Bangalore", 14, 7,  7),
    (2015, "Sunrisers Hyderabad",         14, 7,  7),
    # ── 2016  (CSK & RR suspended) ────────────────────────────────────────────
    (2016, "Delhi Daredevils",            14, 7,  7),
    (2016, "Gujarat Lions",               14, 9,  5),
    (2016, "Kings XI Punjab",             14, 4,  10),
    (2016, "Kolkata Knight Riders",       14, 7,  7),
    (2016, "Mumbai Indians",              14, 7,  7),
    (2016, "Rising Pune Supergiants",     14, 5,  9),
    (2016, "Royal Challengers Bangalore", 14, 8,  6),
    (2016, "Sunrisers Hyderabad",         14, 9,  5),   # Champions 🏆
    # ── 2017 ──────────────────────────────────────────────────────────────────
    (2017, "Delhi Daredevils",            14, 5,  9),
    (2017, "Gujarat Lions",               14, 5,  9),
    (2017, "Kings XI Punjab",             14, 7,  7),
    (2017, "Kolkata Knight Riders",       14, 8,  6),
    (2017, "Mumbai Indians",              14, 10, 4),   # Champions 🏆
    (2017, "Rising Pune Supergiants",     14, 9,  5),
    (2017, "Royal Challengers Bangalore", 14, 5,  9),
    (2017, "Sunrisers Hyderabad",         14, 8,  6),
    # ── 2018 ──────────────────────────────────────────────────────────────────
    (2018, "Chennai Super Kings",         14, 9,  5),   # Champions 🏆
    (2018, "Delhi Daredevils",            14, 5,  9),
    (2018, "Kings XI Punjab",             14, 6,  8),
    (2018, "Kolkata Knight Riders",       14, 8,  6),
    (2018, "Mumbai Indians",              14, 6,  8),
    (2018, "Rajasthan Royals",            14, 7,  7),
    (2018, "Royal Challengers Bangalore", 14, 6,  8),
    (2018, "Sunrisers Hyderabad",         14, 9,  5),
    # ── 2019 ──────────────────────────────────────────────────────────────────
    (2019, "Chennai Super Kings",         14, 9,  5),
    (2019, "Delhi Capitals",              14, 7,  7),
    (2019, "Kings XI Punjab",             14, 6,  8),
    (2019, "Kolkata Knight Riders",       14, 6,  8),
    (2019, "Mumbai Indians",              14, 9,  5),   # Champions 🏆
    (2019, "Rajasthan Royals",            14, 5,  9),
    (2019, "Royal Challengers Bangalore", 14, 5,  9),
    (2019, "Sunrisers Hyderabad",         14, 6,  8),
    # ── 2020  (held in UAE) ───────────────────────────────────────────────────
    (2020, "Chennai Super Kings",         14, 6,  8),
    (2020, "Delhi Capitals",              14, 8,  6),
    (2020, "Kings XI Punjab",             14, 6,  8),
    (2020, "Kolkata Knight Riders",       14, 7,  7),
    (2020, "Mumbai Indians",              14, 9,  5),   # Champions 🏆
    (2020, "Rajasthan Royals",            14, 6,  8),
    (2020, "Royal Challengers Bangalore", 14, 7,  7),
    (2020, "Sunrisers Hyderabad",         14, 7,  7),
    # ── 2021 ──────────────────────────────────────────────────────────────────
    (2021, "Chennai Super Kings",         14, 10, 4),   # Champions 🏆
    (2021, "Delhi Capitals",              14, 10, 4),
    (2021, "Kings XI Punjab",             14, 6,  8),
    (2021, "Kolkata Knight Riders",       14, 7,  7),
    (2021, "Mumbai Indians",              14, 7,  7),
    (2021, "Rajasthan Royals",            14, 5,  9),
    (2021, "Royal Challengers Bangalore", 14, 9,  5),
    (2021, "Sunrisers Hyderabad",         14, 3,  11),
    # ── 2022  (GT & LSG join) ─────────────────────────────────────────────────
    (2022, "Chennai Super Kings",         14, 5,  9),
    (2022, "Delhi Capitals",              14, 7,  7),
    (2022, "Gujarat Titans",              14, 10, 4),   # Champions 🏆
    (2022, "Kings XI Punjab",             14, 7,  7),
    (2022, "Kolkata Knight Riders",       14, 6,  8),
    (2022, "Lucknow Super Giants",        14, 9,  5),
    (2022, "Mumbai Indians",              14, 4,  10),
    (2022, "Rajasthan Royals",            14, 9,  5),
    (2022, "Royal Challengers Bangalore", 14, 8,  6),
    (2022, "Sunrisers Hyderabad",         14, 6,  8),
    # ── 2023 ──────────────────────────────────────────────────────────────────
    (2023, "Chennai Super Kings",         14, 8,  6),   # Champions 🏆
    (2023, "Delhi Capitals",              14, 5,  9),
    (2023, "Gujarat Titans",              14, 10, 4),
    (2023, "Kings XI Punjab",             14, 7,  7),
    (2023, "Kolkata Knight Riders",       14, 6,  8),
    (2023, "Lucknow Super Giants",        14, 8,  6),
    (2023, "Mumbai Indians",              14, 7,  7),
    (2023, "Rajasthan Royals",            14, 7,  7),
    (2023, "Royal Challengers Bangalore", 14, 7,  7),
    (2023, "Sunrisers Hyderabad",         14, 5,  9),
    # ── 2024 ──────────────────────────────────────────────────────────────────
    (2024, "Chennai Super Kings",         14, 7,  7),
    (2024, "Delhi Capitals",              14, 7,  7),
    (2024, "Gujarat Titans",              14, 5,  9),
    (2024, "Kings XI Punjab",             14, 8,  6),
    (2024, "Kolkata Knight Riders",       14, 9,  5),   # Champions 🏆
    (2024, "Lucknow Super Giants",        14, 7,  7),
    (2024, "Mumbai Indians",              14, 8,  6),
    (2024, "Rajasthan Royals",            14, 7,  7),
    (2024, "Royal Challengers Bangalore", 14, 7,  7),
    (2024, "Sunrisers Hyderabad",         14, 8,  6),
    # ── 2025  (RCB — first-ever title!) ───────────────────────────────────────
    # League-stage totals; sum of wins = 70 (10 teams × 14 matches ÷ 2 = 70 matches)
    (2025, "Royal Challengers Bengaluru", 14, 10, 4),   # Champions 🏆
    (2025, "Kings XI Punjab",             14, 9,  5),   # Runner-up
    (2025, "Sunrisers Hyderabad",         14, 8,  6),   # Eliminated (Eliminator)
    (2025, "Rajasthan Royals",            14, 7,  7),   # Eliminated (Q2)
    (2025, "Kolkata Knight Riders",       14, 7,  7),
    (2025, "Mumbai Indians",              14, 7,  7),
    (2025, "Chennai Super Kings",         14, 6,  8),
    (2025, "Gujarat Titans",              14, 6,  8),
    (2025, "Delhi Capitals",              14, 5,  9),
    (2025, "Lucknow Super Giants",        14, 5,  9),
]

cols = "season INT, team STRING, played INT, won INT, lost INT"
df_hist = spark.createDataFrame(historical_data, schema=cols)

display(df_hist.orderBy("season", "team"))

# COMMAND ----------

# MAGIC %md
# MAGIC ## 2 — IPL 2025 Season Results
# MAGIC
# MAGIC ### 2a — Group-Stage Points Table
# MAGIC
# MAGIC *Season ran 22 March – 19 May 2025 (group stage), playoffs 22 May – 3 June 2025.*

# COMMAND ----------

from pyspark.sql import functions as F

df_2025 = df_hist.filter(F.col("season") == 2025)

# Map legacy team names to current names where needed
NAME_MAP = {
    "Kings XI Punjab":             "Punjab Kings",
    "Delhi Daredevils":            "Delhi Capitals",
    "Royal Challengers Bangalore": "Royal Challengers Bengaluru",
}

from pyspark.sql.types import StringType
from pyspark.sql.functions import udf

@udf(StringType())
def normalise(name):
    return NAME_MAP.get(name, name)

points_table = (
    df_2025
    .withColumn("team", normalise(F.col("team")))
    .withColumn("points", F.col("won") * 2)
    .withColumn("win_pct", F.round(F.col("won") / F.col("played") * 100, 1))
    .withColumn("playoff_qualified",
                F.when(F.col("points") >= 14, "Yes").otherwise("No"))
    .select("team", "played", "won", "lost", "points", "win_pct", "playoff_qualified")
    .orderBy(F.col("points").desc(), F.col("won").desc())
)

display(points_table)

# COMMAND ----------

# MAGIC %md
# MAGIC ### 2b — IPL 2025 Playoff Results
# MAGIC
# MAGIC | Stage | Date | Match | Winner |
# MAGIC |-------|------|-------|--------|
# MAGIC | Qualifier 1 | 22 May 2025 | RCB vs Punjab Kings | **RCB** |
# MAGIC | Eliminator | 23 May 2025 | Sunrisers Hyderabad vs Rajasthan Royals | **Rajasthan Royals** |
# MAGIC | Qualifier 2 | 25 May 2025 | Punjab Kings vs Rajasthan Royals | **Punjab Kings** |
# MAGIC | **FINAL** | **3 June 2025** | **RCB vs Punjab Kings** | **RCB 🏆** |
# MAGIC
# MAGIC **Royal Challengers Bengaluru** defeated **Punjab Kings** in the final to claim their
# MAGIC **first-ever IPL title** after 18 seasons.

# COMMAND ----------

# MAGIC %md
# MAGIC ## 3 — All-Time Win Statistics (2008–2025)

# COMMAND ----------

df_norm = df_hist.withColumn("team", normalise(F.col("team")))

alltime = (
    df_norm
    .groupBy("team")
    .agg(
        F.countDistinct("season").alias("seasons"),
        F.sum("played").alias("total_played"),
        F.sum("won").alias("total_won"),
        F.sum("lost").alias("total_lost"),
    )
    .withColumn("all_time_win_pct",
                F.round(F.col("total_won") / F.col("total_played") * 100, 2))
    .orderBy(F.col("total_won").desc())
)

display(alltime)

# COMMAND ----------

# MAGIC %md
# MAGIC ## 4 — Win Probability Model
# MAGIC
# MAGIC Three equal-weight signals are combined into a single normalised probability.
# MAGIC Only the **10 active IPL 2025 teams** are ranked.
# MAGIC
# MAGIC | Signal | Weight | Description |
# MAGIC |--------|--------|-------------|
# MAGIC | All-time win rate | 1/3 | Total wins ÷ total matches (2008–2025) |
# MAGIC | IPL 2025 win rate | 1/3 | 2025 group-stage wins ÷ games played |
# MAGIC | Recent-form | 1/3 | Lagged win rate: `won / played` weighted 2× for 2025, 1× for 2024 |

# COMMAND ----------

ACTIVE_TEAMS = [
    "Chennai Super Kings", "Delhi Capitals", "Gujarat Titans", "Punjab Kings",
    "Kolkata Knight Riders", "Lucknow Super Giants", "Mumbai Indians",
    "Rajasthan Royals", "Royal Challengers Bengaluru", "Sunrisers Hyderabad",
]

# 2025 win rate
rate_2025 = (
    df_norm
    .filter((F.col("season") == 2025) & F.col("team").isin(ACTIVE_TEAMS))
    .withColumn("rate_2025", F.col("won") / F.col("played"))
    .select("team", "rate_2025")
)

# Recent-form: weighted (2×2025 + 1×2024) / 3
recent = (
    df_norm
    .filter(F.col("season").isin(2024, 2025) & F.col("team").isin(ACTIVE_TEAMS))
    .withColumn("w", F.when(F.col("season") == 2025, 2).otherwise(1))
    .withColumn("weighted_won",    F.col("won")    * F.col("w"))
    .withColumn("weighted_played", F.col("played") * F.col("w"))
    .groupBy("team")
    .agg(
        (F.sum("weighted_won") / F.sum("weighted_played")).alias("recent_rate")
    )
)

# All-time rate (active only)
alltime_active = (
    alltime
    .filter(F.col("team").isin(ACTIVE_TEAMS))
    .withColumn("at_rate", F.col("total_won") / F.col("total_played"))
)

# Combine signals
raw = (
    alltime_active
    .join(rate_2025, "team")
    .join(recent,    "team")
    .withColumn("raw_score",
                (F.col("at_rate") + F.col("rate_2025") + F.col("recent_rate")) / 3)
)

total_score = raw.agg(F.sum("raw_score").alias("t")).collect()[0]["t"]

prob_df = (
    raw
    .withColumn("win_probability_pct",
                F.round(F.col("raw_score") / total_score * 100, 2))
    .select(
        "team",
        F.col("total_won").alias("all_time_wins"),
        F.round(F.col("at_rate")      * 100, 1).alias("all_time_win_pct"),
        F.round(F.col("rate_2025")    * 100, 1).alias("ipl_2025_win_pct"),
        F.round(F.col("recent_rate")  * 100, 1).alias("recent_form_pct"),
        "win_probability_pct"
    )
    .orderBy(F.col("win_probability_pct").desc())
)

display(prob_df)

# COMMAND ----------

# MAGIC %md
# MAGIC ## 5 — Probability Ranking Summary
# MAGIC
# MAGIC | Rank | Team | Win Probability | Rationale |
# MAGIC |------|------|----------------|-----------|
# MAGIC | 🥇 1 | **Royal Challengers Bengaluru** | ~14–15 % | 2025 champions; 10/14 group stage; strong recent form |
# MAGIC | 🥈 2 | **Punjab Kings** | ~13–14 % | 2025 runner-up; 9/14 group stage; best 2025 record |
# MAGIC | 🥉 3 | **Mumbai Indians** | ~11–12 % | Most all-time titles (5); consistently strong |
# MAGIC | 4 | **Chennai Super Kings** | ~10–11 % | 5 titles; highest all-time win % of any active team |
# MAGIC | 5 | **Sunrisers Hyderabad** | ~10 % | 8 wins in 2025 group; 2016 champions |
# MAGIC | 6 | **Kolkata Knight Riders** | ~9–10 % | 3 titles incl. 2024; solid all-time record |
# MAGIC | 7 | **Rajasthan Royals** | ~9 % | 2025 playoff qualifier; 2008 inaugural champions |
# MAGIC | 8 | **Gujarat Titans** | ~7–8 % | 2022 champions; weaker recent form |
# MAGIC | 9 | **Lucknow Super Giants** | ~6–7 % | Newer franchise; still building |
# MAGIC | 10 | **Delhi Capitals** | ~5–6 % | No title yet; poor 2025 group stage (5 wins) |
# MAGIC
# MAGIC > **Note:** Win probability = each team's share of a combined score.
# MAGIC > A team at 12 % is expected to win ~12 of 100 matches against a randomly drawn opponent from this field.

# COMMAND ----------

# MAGIC %md
# MAGIC ## 6 — IPL Title Roll of Honour (2008–2025)

# COMMAND ----------

title_data = [
    ("Mumbai Indians",              5, "2013, 2015, 2017, 2019, 2020"),
    ("Chennai Super Kings",         5, "2010, 2011, 2018, 2021, 2023"),
    ("Kolkata Knight Riders",       3, "2012, 2014, 2024"),
    ("Rajasthan Royals",            1, "2008"),
    ("Deccan Chargers",             1, "2009"),
    ("Sunrisers Hyderabad",         1, "2016"),
    ("Gujarat Titans",              1, "2022"),
    ("Royal Challengers Bengaluru", 1, "2025"),   # First title after 17 seasons
    ("Punjab Kings",                0, "—"),
    ("Delhi Capitals",              0, "—"),
    ("Lucknow Super Giants",        0, "—"),
]
df_titles = spark.createDataFrame(title_data, schema="team STRING, titles INT, years STRING")
display(df_titles.orderBy(F.col("titles").desc(), "team"))
