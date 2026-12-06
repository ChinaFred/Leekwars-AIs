import os, shutil, sys, re
G = '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32'
BASE = G + '/instr/dist'
def make(name, patches):
    d = f"{G}/var/{name}/dist"
    if os.path.exists(f"{G}/var/{name}"): shutil.rmtree(f"{G}/var/{name}")
    shutil.copytree(BASE, d)
    for rel, old, new in patches:
        p = os.path.join(d, rel)
        s = open(p).read()
        assert old in s, (name, rel, old[:60])
        s = s.replace(old, new, 1)
        open(p, 'w').write(s)
GP = 'Main/GrosPoivreau_Book.js'
NEXT = 'Classes/Plannification/BeamNext.js'
BEAM = 'Classes/Plannification/BookBeam.js'
STEP = 'Classes/Plannification/BeamStep.js'
hit_old = "HIT_LOSS_FRACTION * (step.outcome.exposed + due)"
hit_new = "Math.min(1, HIT_LOSS_FRACTION * (step.outcome.rate ?? 0.503) / 0.503) * (step.outcome.exposed + due)"
flee_old = "step.retreat && step.supports.length === 0 && step.allyAid === null && step.summon === null"
flee_new = "step.retreat && step.allyAid === null && step.summon === null && (step.supports.length === 0 || (!(step.outcome.heal > 0) && !(step.danger > 0)))"
V = {
 'base': [],
 'p_def_leger': [(GP, 'defense: DEFENSE.normal', 'defense: DEFENSE.leger')],
 'p_surv_temeraire': [(GP, 'survival: SURVIVAL.important', 'survival: SURVIVAL.temeraire')],
 'p_att_acharne': [(GP, 'attack: ATTACK.offensif', 'attack: ATTACK.acharne')],
 'p_kill_prio': [(GP, 'kill: KILL.fort', 'kill: KILL.prioritaire')],
 'p_heal_indiff': [(GP, 'selfHeal: SELF_HEAL.accessoire', 'selfHeal: SELF_HEAL.indifferent')],
 'p_testoff': [(GP, 'attack: ATTACK.offensif', 'attack: ATTACK.acharne'), (GP, 'defense: DEFENSE.normal', 'defense: DEFENSE.leger')],
 'c_hit_learned': [(NEXT, hit_old, hit_new)],
 'c_hit_05': [(NEXT, hit_old, "0.5 * (step.outcome.exposed + due)")],
 'c_flee_value': [(BEAM, flee_old, flee_new)],
 'c_death_learned': [(STEP, ": bound >= limit ||", ": bound * (rate === undefined ? 1 : Math.min(1.6, rate / 0.503)) >= limit ||"), (STEP, "bound / (state.life + restored - self));", "bound * (rate === undefined ? 1 : Math.min(1.6, rate / 0.503)) / (state.life + restored - self));"), (NEXT, hit_old, hit_new)],
 'c_no_share': [('Classes/Plannification/BeamFacts.js', 'export const OPENING_SHOT_SHARE = 0.595;', 'export const OPENING_SHOT_SHARE = 1;')],
 'pc_testoff_both': [(GP, 'attack: ATTACK.offensif', 'attack: ATTACK.acharne'), (GP, 'defense: DEFENSE.normal', 'defense: DEFENSE.leger'), (NEXT, hit_old, hit_new), (BEAM, flee_old, flee_new)],
 'pc_defleger_both': [(GP, 'defense: DEFENSE.normal', 'defense: DEFENSE.leger'), (NEXT, hit_old, hit_new), (BEAM, flee_old, flee_new)],
 'c_flee_all': [(BEAM, flee_old, "step.retreat")],
 'c_flee_all_hit': [(BEAM, flee_old, "step.retreat"), (NEXT, hit_old, hit_new)],
 'c_both': [(NEXT, hit_old, hit_new), (BEAM, flee_old, flee_new)],
}
for name in (sys.argv[1:] or V):
    make(name, V[name]); print('made', name)
